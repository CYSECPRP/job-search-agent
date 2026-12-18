import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { Problem, type Workspace } from "../domain/workspace.ts";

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
  await db.exec(
    await readFile(
      join(process.cwd(), "supabase/migrations/0001_workspace.sql"),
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
async function transaction<T>(work: Work<T>) {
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

export async function save(
  owner: string,
  revision: number,
  workspace: Workspace,
  reschedule = false,
) {
  const payload = JSON.stringify(workspace);
  if (Buffer.byteLength(payload) > 12000000)
    throw new Problem(
      "Workspace at capacity. Export and clear old jobs first.",
    );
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
      lease_until=case when $4 then null else lease_until end
      where owner=$1 and revision=$2 returning revision`,
      [owner, revision, payload, reschedule, next],
    );
    if (!saved)
      throw new Problem(
        "This workspace changed. Reload before continuing.",
        409,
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

export async function claimScheduled() {
  return transaction(async (query) => {
    await query("delete from job_agent.usage where expires<now()");
    const [next] = await query<{
      owner: string;
    }>(`update job_agent.workspaces set lease_until=now()+interval '5 minutes'
      where owner=(select owner from job_agent.workspaces where next_scan <= now() and (lease_until is null or lease_until<now())
      order by next_scan for update skip locked limit 1) returning owner`);
    return next?.owner;
  });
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
