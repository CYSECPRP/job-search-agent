import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import {
  draftBudget,
  Problem,
  type Kit,
  type Workspace,
} from "../domain/workspace.ts";

type Run = <Row extends Record<string, unknown>>(
  text: string,
  args?: unknown[],
) => Promise<Row[]>;
type Work<T> = (query: Run) => Promise<T>;
type Database = { transaction: <T>(work: Work<T>) => Promise<T> };
type RecordRow = { revision: number; payload: Workspace };

export function localMode() {
  if (process.env.NODE_TEST_CONTEXT) return true;
  return (
    !process.env.JOB_AGENT_DATABASE_URL &&
    (process.env.NODE_ENV !== "production" ||
      process.env.JOB_AGENT_LOCAL === "1")
  );
}

async function open(): Promise<Database> {
  if (!localMode()) {
    if (!process.env.JOB_AGENT_DATABASE_URL)
      throw new Problem("Hosting is not configured.", 503);
    const pool = new Pool({
      connectionString: process.env.JOB_AGENT_DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 6000,
      idleTimeoutMillis: 10000,
    });
    return {
      async transaction(work) {
        const client = await pool.connect();
        try {
          await client.query("begin");
          const result = await work(
            async (text, args) => (await client.query(text, args)).rows,
          );
          await client.query("commit");
          return result;
        } catch (error) {
          await client.query("rollback");
          throw error;
        } finally {
          client.release();
        }
      },
    };
  }
  const root = join(process.cwd(), ".private");
  const temporary =
    !!process.env.NODE_TEST_CONTEXT ||
    process.env.JOB_AGENT_TEMPORARY_STORE === "1";
  if (!temporary) await mkdir(root, { recursive: true, mode: 0o700 });
  const db = new PGlite(temporary ? "memory://" : join(root, "pg"));
  for (const migration of [
    "0001_workspace.sql",
    "0002_documents.sql",
    "0003_automation.sql",
    "0004_telegram.sql",
  ])
    await db.exec(
      await readFile(
        join(process.cwd(), "supabase/migrations", migration),
        "utf8",
      ),
    );
  return {
    transaction: (work) =>
      db.transaction(async (tx) =>
        work(
          async <Row extends Record<string, unknown>>(
            text: string,
            args?: unknown[],
          ) => (await tx.query<Row>(text, args)).rows,
        ),
      ),
  };
}

const shared = globalThis as typeof globalThis & {
  jobDatabase?: Promise<Database>;
};
export async function transaction<T>(work: Work<T>) {
  shared.jobDatabase ??= open().catch((error) => {
    shared.jobDatabase = undefined;
    throw error;
  });
  return (await shared.jobDatabase).transaction(work);
}

export function asOwner<T>(owner: string, work: Work<T>) {
  if (!owner) throw new Problem("Sign in first.", 401);
  return transaction(async (query) => {
    await query("set local role job_agent_user");
    await query("select set_config('job_agent.owner', $1, true)", [owner]);
    return work(query);
  });
}

export async function unchanged(owner: string, revision: number) {
  const rows = await asOwner(owner, (query) =>
    query("select 1 from job_agent.workspaces where owner=$1 and revision=$2", [
      owner,
      revision,
    ]),
  );
  return !!rows.length;
}

export async function load(
  owner: string,
  initial?: () => Workspace,
): Promise<RecordRow> {
  return asOwner(owner, async (query) => {
    const [row] = await query<RecordRow>(
      "select revision,payload from job_agent.workspaces where owner=$1",
      [owner],
    );
    if (row) return row;
    if (!initial) throw new Problem("Workspace not found.", 404);
    await query(
      "insert into job_agent.workspaces (owner,payload) values ($1,$2::jsonb) on conflict do nothing",
      [owner, JSON.stringify(initial())],
    );
    return (
      await query<RecordRow>(
        "select revision,payload from job_agent.workspaces where owner=$1",
        [owner],
      )
    )[0];
  });
}

const pendingPDFs = new WeakMap<Kit, Buffer>();
export function stageDocument(kit: Kit, bytes: Buffer) {
  pendingPDFs.set(kit, bytes);
}

export async function readDocument(owner: string, digest: string) {
  const [row] = await asOwner(owner, (query) =>
    query<{ bytes: Uint8Array }>(
      "select bytes from job_agent.documents where owner=$1 and digest=$2",
      [owner, digest],
    ),
  );
  if (!row || createHash("sha256").update(row.bytes).digest("hex") !== digest)
    throw new Problem(
      "Verified PDF unavailable. Rebuild and review this kit.",
      409,
    );
  return Buffer.from(row.bytes);
}

export async function save(
  owner: string,
  revision: number,
  workspace: Workspace,
  reschedule = false,
  lease?: string,
) {
  const payload = JSON.stringify(workspace);
  if (Buffer.byteLength(payload) > 12000000)
    throw new Problem(
      "Workspace at capacity. Export and clear old jobs first.",
    );
  const { resume } = draftBudget(workspace);
  const due =
    workspace.preferences.autoDraft &&
    workspace.profile.confirmed &&
    !workspace.sample
      ? workspace.jobs
          .flatMap((job) =>
            job.automation?.state === "queued"
              ? [job.automation.retry ?? new Date().toISOString()]
              : [],
          )
          .sort()[0]
      : undefined;
  const next = workspace.preferences.interval
    ? new Date(
        Date.now() + workspace.preferences.interval * 3600000,
      ).toISOString()
    : null;
  return asOwner(owner, async (query) => {
    const [saved] = await query<{ revision: number }>(
      `update job_agent.workspaces set
      payload=$3::jsonb, revision=revision+1, updated_at=now(),
      next_scan=case when $4 then $5::timestamptz else next_scan end,
      next_task=$6::timestamptz,
      lease_until=case when $4 or $7::text is not null then null else lease_until end,
      lease_id=case when $4 or $7::text is not null then null else lease_id end
      where owner=$1 and revision=$2 and ($7::text is null or (lease_id=$7 and lease_until>now())) returning revision`,
      [
        owner,
        revision,
        payload,
        reschedule,
        next,
        due && resume && due < resume ? resume : (due ?? null),
        lease ?? null,
      ],
    );
    if (!saved)
      throw new Problem(
        "This workspace changed. Reload before continuing.",
        409,
      );
    const retained: string[] = [];
    for (const job of workspace.jobs)
      for (const kit of job.kits) {
        if (!kit.letter) continue;
        retained.push(kit.letter.digest);
        const bytes = pendingPDFs.get(kit);
        if (bytes)
          await query(
            "insert into job_agent.documents(owner,digest,bytes) values ($1,$2,$3) on conflict do nothing",
            [owner, kit.letter.digest, bytes],
          );
      }
    await query(
      "delete from job_agent.documents where owner=$1 and not (digest = any($2::text[]))",
      [owner, retained],
    );
    return saved.revision;
  });
}

export async function remove(owner: string, revision: number) {
  return asOwner(owner, async (query) => {
    const rows = await query(
      "delete from job_agent.workspaces where owner=$1 and revision=$2 returning owner",
      [owner, revision],
    );
    if (!rows.length) throw new Problem("Reload before deleting data.", 409);
  });
}

export async function claimWork() {
  return transaction(async (query) => {
    await query("delete from job_agent.usage where expires<now()");
    const [next] = await query<{ owner: string; lease: string; scan: boolean }>(
      `update job_agent.workspaces set lease_until=now()+interval '5 minutes', lease_id=$1
       where owner=(select owner from job_agent.workspaces where least(next_scan,next_task) <= now() and (lease_until is null or lease_until<now())
       order by least(next_scan,next_task) for update skip locked limit 1)
       returning owner, lease_id as lease, coalesce(next_scan<=now(),false) as scan`,
      [randomUUID()],
    );
    return next;
  });
}

export async function claimScheduled() {
  return (await claimWork())?.owner;
}

export async function deferWork(owner: string, lease: string) {
  await asOwner(owner, (query) =>
    query(
      "update job_agent.workspaces set lease_until=now()+interval '15 seconds',lease_id=null where owner=$1 and lease_id=$2",
      [owner, lease],
    ),
  );
}

const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const bucket = (owner: string, kind: string, seconds: number) =>
  `${kind}:${hash(owner)}:${Math.floor(Date.now() / (seconds * 1000))}`;

export async function reserve(
  owner: string,
  kind: string,
  cost: number,
  perUser: number,
  global: number,
  seconds = 86400,
) {
  if (
    ![cost, perUser, global].every(
      (value) => Number.isSafeInteger(value) && value > 0 && value < 2147483647,
    )
  )
    throw new Problem(`${kind} is not configured.`, 503);
  return transaction(async (query) => {
    for (const [identifier, limit] of [
      ["*", global],
      [owner, perUser],
    ] as const) {
      const rows = await query(
        `insert into job_agent.usage as meter (bucket,amount,expires)
        select $1,$2::int,now()+$4::int*interval '1 second' where $2::int<=$3::int
        on conflict (bucket) do update set amount=meter.amount+excluded.amount
        where meter.amount+excluded.amount<=$3 returning amount`,
        [bucket(identifier, kind, seconds), cost, limit, seconds],
      );
      if (!rows.length)
        throw new Problem(
          `${kind} limit reached. Try again after the next reset.`,
          429,
        );
    }
  });
}

export function used(owner: string, kind: string) {
  return transaction(
    async (query) =>
      (
        await query<{ amount: number }>(
          "select amount from job_agent.usage where bucket=$1",
          [bucket(owner, kind, 86400)],
        )
      )[0]?.amount ?? 0,
  );
}
