import { createHash, randomBytes } from "node:crypto";
import { Client, LogLevel } from "@notionhq/client";
import { EncryptJWT, jwtDecrypt } from "jose";
import { z } from "zod";
import { setTimeout as pace } from "node:timers/promises";
import { iso, Problem, type Workspace } from "../domain/workspace.ts";

export function notionEnabled() {
  return !!(
    process.env.JOB_AGENT_DATABASE_URL &&
    process.env.JOB_AGENT_ORIGIN?.startsWith("https://") &&
    process.env.JOB_AGENT_NOTION_ID &&
    process.env.JOB_AGENT_NOTION_SECRET &&
    (process.env.JOB_AGENT_REVIEW_SECRET?.length ?? 0) >= 32
  );
}
const origin = () => `${process.env.JOB_AGENT_ORIGIN}/api/notion`;
const encryptionKey = (secret: string) =>
  createHash("sha256").update("rolelane/notion/v1:").update(secret).digest();
export const cookieName = "__Host-rolelane-notion";
export const options = {
  httpOnly: true,
  secure: true,
  path: "/",
  sameSite: "lax" as const,
  maxAge: 600,
};
export const notionCommands = z.discriminatedUnion("action", [
  z.object({ action: z.literal("notionConnect") }),
  z.object({ action: z.literal("notionDisconnect") }),
  z.object({ action: z.literal("notionPublish"), confirm: z.literal(true) }),
  z.object({
    action: z.literal("notionSync"),
    source: z.uuid(),
    ids: z.array(z.string().min(1).max(90)).min(1).max(10),
    confirm: z.literal(true),
  }),
]);
export const grantSchema = z.object({
  sub: z.string().min(1),
  key: z.string().min(1),
  name: z.string(),
});

export async function sealGrant(
  subject: string,
  scope: "state" | "publish",
  key: string,
  name: string,
  secret: string,
) {
  return new EncryptJWT({ key, name })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setSubject(subject)
    .setAudience(scope)
    .setIssuedAt()
    .setExpirationTime("10m")
    .encrypt(encryptionKey(secret));
}
export async function openGrant(
  cookie: string,
  audience: "state" | "publish",
  secret: string,
  owner?: string,
) {
  try {
    const { payload } = await jwtDecrypt(cookie, encryptionKey(secret), {
      audience,
      subject: owner,
      keyManagementAlgorithms: ["dir"],
      contentEncryptionAlgorithms: ["A256GCM"],
    });
    return grantSchema.parse(payload);
  } catch {
    throw new Problem("Connect Notion again to continue.", 401);
  }
}

export async function connect(owner: string) {
  if (!notionEnabled()) throw new Problem("Notion is not enabled.", 503);
  const state = randomBytes(32).toString("base64url");
  const url = new URL("https://api.notion.com/v1/oauth/authorize");
  url.search = new URLSearchParams({
    owner: "user",
    client_id: process.env.JOB_AGENT_NOTION_ID!,
    redirect_uri: origin(),
    response_type: "code",
    state,
  }).toString();
  return {
    url: url.href,
    cookie: await sealGrant(
      owner,
      "state",
      state,
      "",
      process.env.JOB_AGENT_REVIEW_SECRET!,
    ),
  };
}

const client = (auth?: string) =>
  new Client({
    auth,
    timeoutMs: 12000,
    logLevel: LogLevel.ERROR,
    logger: () => {},
  });

export async function exchange(cookie: string, state: string, code: string) {
  if (!notionEnabled() || !code || !state)
    throw new Problem("Notion consent was not completed.");
  const current = await openGrant(
    cookie,
    "state",
    process.env.JOB_AGENT_REVIEW_SECRET!,
  );
  if (current.key !== state) throw new Problem("Notion approval expired.");
  const grant = await client().oauth.token({
    client_id: process.env.JOB_AGENT_NOTION_ID!,
    client_secret: process.env.JOB_AGENT_NOTION_SECRET!,
    grant_type: "authorization_code",
    code,
    redirect_uri: origin(),
  });
  return sealGrant(
    current.sub,
    "publish",
    grant.access_token,
    grant.workspace_name || "Notion",
    process.env.JOB_AGENT_REVIEW_SECRET!,
  );
}

export function notionRows(workspace: Workspace) {
  return workspace.jobs
    .filter((job) => job.source !== "Sample" && job.stage !== "Hidden")
    .map((job) =>
      [job.company, job.title, job.stage, job.deadline || "No deadline"].join(
        " | ",
      ),
    );
}

function notionWriter(key: string, source: string) {
  const api = client(key);
  const text = (content: string) => [
    { type: "text" as const, text: { content } },
  ];
  return {
    async find(identity: string) {
      const page = await api.dataSources.query({
        data_source_id: source,
        filter: { property: "Rolelane Key", rich_text: { equals: identity } },
        page_size: 2,
      });
      return page.results.map((result) => result.id);
    },
    async write(
      row: {
        identity: string;
        company: string;
        role: string;
        status: string;
        deadline: string;
      },
      id?: string,
    ) {
      const properties = {
        "Rolelane Key": { rich_text: text(row.identity) },
        Name: { title: text(row.company) },
        Role: { rich_text: text(row.role) },
        Status: { rich_text: text(row.status) },
        Deadline: { date: row.deadline ? { start: row.deadline } : null },
      };
      await pace(360);
      if (id) await api.pages.update({ page_id: id, properties });
      else
        await api.pages.create({
          parent: { type: "data_source_id", data_source_id: source },
          properties,
        });
      await pace(360);
    },
  };
}

export async function syncRows(
  workspace: Workspace,
  owner: string,
  ids: string[],
  writer: ReturnType<typeof notionWriter>,
) {
  const requested = new Set(ids);
  const jobs = workspace.jobs.filter(
    (job) =>
      job.source !== "Sample" &&
      job.stage !== "Hidden" &&
      requested.has(job.id),
  );
  if (!jobs.length || jobs.length > 10 || requested.size !== jobs.length)
    throw new Problem("Select up to ten current non-sample records.");
  let created = 0,
    updated = 0;
  try {
    for (const job of jobs) {
      const identity = createHash("sha256")
        .update(JSON.stringify([owner, job.id]))
        .digest("hex");
      const found = await writer.find(identity);
      if (found.length > 1)
        throw new Problem(
          "Duplicate Rolelane keys in Notion. Resolve them before syncing again.",
        );
      await writer.write(
        {
          identity,
          company: job.company,
          role: job.title,
          status: job.stage,
          deadline: job.deadline,
        },
        found[0],
      );
      if (found.length) updated++;
      else created++;
    }
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem(
      `Notion sync stopped after ${created + updated} confirmed rows. Check the table, schema and access before continuing.`,
      502,
    );
  }
  return `Notion: ${created} created, ${updated} updated.`;
}

export async function syncNotion(
  workspace: Workspace,
  owner: string,
  key: string,
  source: string,
  ids: string[],
) {
  return syncRows(workspace, owner, ids, notionWriter(key, source));
}

export async function publish(workspace: Workspace, key: string) {
  const rows = notionRows(workspace);
  if (!rows.length) throw new Problem("No non-sample roles to export.");
  const children = [];
  for (let start = 0; start < rows.length; start += 3) {
    children.push({
      type: "paragraph" as const,
      paragraph: {
        rich_text: [
          { text: { content: rows.slice(start, start + 3).join("\n") } },
        ],
      },
    });
  }
  try {
    const page = await client(key).pages.create({
      parent: { workspace: true },
      properties: {
        title: {
          title: [
            {
              text: {
                content: `Rolelane | Applications ${iso().slice(0, 10)}`,
              },
            },
          ],
        },
      },
      children,
    });
    return `https://www.notion.so/${z.uuid().parse(page.id).replaceAll("-", "")}`;
  } catch {
    throw new Problem(
      "Could not confirm export. Check your Notion workspace before trying again.",
      502,
    );
  }
}
