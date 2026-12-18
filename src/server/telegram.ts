import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import { earlyCareer } from "../domain/eligibility.ts";
import { evaluate } from "../domain/evaluation.ts";
import {
  iso,
  listingSchema,
  newJob,
  Problem,
  type Job,
  type Posting,
} from "../domain/workspace.ts";
import { duplicate, queueDraft } from "./discovery.ts";
import { asOwner, load, reserve, save, transaction } from "./store.ts";

const pairHash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export function telegramEnabled() {
  return (
    !!process.env.JOB_AGENT_TELEGRAM_TOKEN &&
    /^[a-z0-9_]{3,29}bot$/i.test(process.env.JOB_AGENT_TELEGRAM_BOT ?? "") &&
    /^[A-Za-z0-9_-]{32,256}$/.test(
      process.env.JOB_AGENT_TELEGRAM_SECRET ?? "",
    ) &&
    process.env.JOB_AGENT_ORIGIN?.startsWith("https://") === true
  );
}

export async function registerWebhook() {
  if (!telegramEnabled())
    throw new Problem("Set the private Telegram configuration first.");
  const url = new URL("/api/telegram", process.env.JOB_AGENT_ORIGIN);
  const response = await fetch(
    `https://api.telegram.org/bot${process.env.JOB_AGENT_TELEGRAM_TOKEN}/setWebhook`,
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: url.href,
        secret_token: process.env.JOB_AGENT_TELEGRAM_SECRET,
        allowed_updates: ["message", "channel_post"],
        max_connections: 4,
      }),
    },
  );
  if (!response.ok || !(await response.json()).ok)
    throw new Problem("Telegram webhook registration failed.");
}

export function correctWebhook(value: string) {
  const expected = process.env.JOB_AGENT_TELEGRAM_SECRET;
  return (
    !!expected &&
    expected.length >= 32 &&
    timingSafeEqual(
      Buffer.from(pairHash(value)),
      Buffer.from(pairHash(expected)),
    )
  );
}

type Connection = {
  owner: string;
  peer: string | null;
  channels: string[];
  alerts: boolean;
};
const connection = async (owner: string) =>
  (
    await asOwner(owner, (query) =>
      query<Connection>(
        "select owner,peer,channels,alerts from job_agent.telegram where owner=$1",
        [owner],
      ),
    )
  )[0];

export async function telegramStatus(owner: string) {
  const row = await connection(owner);
  return {
    connected: !!row?.peer,
    channels: row?.channels ?? [],
    alerts: row?.alerts ?? true,
  };
}

export async function pairTelegram(owner: string) {
  await reserve(owner, "Pairing", 1, 6, 200, 3600);
  const token = randomBytes(24).toString("base64url");
  const result = await asOwner(owner, (query) =>
    query(
      `insert into job_agent.telegram as current (owner,pairing,expires)
    values ($1,$2,now()+interval '10 minutes') on conflict (owner) do update set pairing=excluded.pairing, expires=excluded.expires
    where current.peer is null returning owner`,
      [owner, pairHash(token)],
    ),
  );
  if (!result.length)
    throw new Problem("Disconnect the current Telegram account first.");
  return `https://t.me/${process.env.JOB_AGENT_TELEGRAM_BOT}?start=${token}`;
}

export async function disconnectTelegram(owner: string) {
  await asOwner(owner, (query) =>
    query("delete from job_agent.telegram where owner=$1", [owner]),
  );
}

async function bot(
  method: "getChatMember" | "sendMessage",
  data: Record<string, unknown>,
) {
  const response = await fetch(
    `https://api.telegram.org/bot${process.env.JOB_AGENT_TELEGRAM_TOKEN}/${method}`,
    {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    },
  );
  if (!response.ok)
    throw new Problem("Telegram could not confirm the request.");
  return z
    .object({
      ok: z.literal(true),
      result: z.object({ status: z.string().optional() }),
    })
    .parse(await response.json()).result;
}

async function authorized(channel: string, peer: string) {
  for (const account of [
    peer,
    process.env.JOB_AGENT_TELEGRAM_TOKEN?.split(":")[0],
  ]) {
    if (!account || !/^\d+$/.test(account)) return false;
    const { status } = await bot("getChatMember", {
      chat_id: channel,
      user_id: Number(account),
    });
    if (status !== "creator" && status !== "administrator") return false;
  }
  return true;
}

export async function configureTelegram(
  owner: string,
  channels: string[],
  alerts: boolean,
) {
  const row = await connection(owner);
  if (!row?.peer) throw new Problem("Pair a private Telegram account first.");
  const unique = [...new Set(channels)];
  for (const channel of unique)
    if (!(await authorized(channel, row.peer)))
      throw new Problem(
        "Only channels and groups administered by both you and the bot can be linked.",
      );
  await asOwner(owner, (query) =>
    query(
      "update job_agent.telegram set channels=$2::text[], alerts=$3 where owner=$1 and peer=$4",
      [owner, unique, alerts, row.peer],
    ),
  );
}

export async function sendAlert(owner: string, job: Job) {
  if (!telegramEnabled()) return;
  const row = await connection(owner);
  if (!row?.peer || !row.alerts) return;
  const text =
    job.automation?.state === "prepared"
      ? "Your draft is ready for review."
      : "A listing needs your review.";
  await bot("sendMessage", {
    chat_id: row.peer,
    text: `${text} No application sent.\n${process.env.JOB_AGENT_ORIGIN}/#matches/${job.id}`,
    link_preview_options: { is_disabled: true },
  });
}

function field(text: string, labels: string) {
  return (
    text
      .match(
        new RegExp(`^[ \\t]*(?:${labels})[ \\t]*[:=-][ \\t]*([^\\n]+)`, "im"),
      )?.[1]
      .trim()
      .slice(0, 240) ?? ""
  );
}

export function parseAlert(
  input: string,
  hidden: string[] = [],
  published = "",
): Posting | undefined {
  const text = input
    .replace(/\r/g, "")
    .replace(/^\/job\b\s*/i, "")
    .replace(/^[\p{Extended_Pictographic}\uFE0F*\t ]+/gmu, "")
    .replace(/\*\*/g, "")
    .trim();
  if (
    !/\b(?:jd|opening|hiring|job|internship|intern|graduate|apply|vacancy|role)\b/i.test(
      text,
    )
  )
    return;
  const urls = [
    ...new Set(
      [...(text.match(/https:\/\/[^\s<>"']+/gi) ?? []), ...hidden]
        .map((link) => link.replace(/[.,;)\]]+$/, ""))
        .filter((link) => {
          if (!URL.canParse(link) || link.length > 1800) return false;
          const url = new URL(link);
          return (
            url.protocol === "https:" &&
            !url.username &&
            !url.password &&
            !url.port &&
            url.hostname.includes(".")
          );
        }),
    ),
  ];
  const formUrl = urls.find((link) =>
    /^https:\/\/(?:forms\.gle\/|docs\.google\.com\/forms\/)/i.test(link),
  );
  const other = urls.filter((link) => link !== formUrl);
  const applyUrl =
    other.find((link) =>
      text
        .split("\n")
        .some(
          (line) =>
            line.includes(link) && /\b(?:apply|application)\b/i.test(line),
        ),
    ) ??
    other[1] ??
    other[0];
  const url = other.find((link) => link !== applyUrl) ?? other[0] ?? formUrl;
  if (!url) return;
  const visible = text.replace(/https?:\/\/\S+/gi, "").trim();
  const headline = visible.split("\n")[0];
  const hiring = headline.match(
    /^(.{2,80}?)\s+(?:is\s+)?hiring(?:\s+for)?\s+(.{2,140})$/i,
  );
  const at = headline.match(/^(.{2,140}?)\s+(?:at|@)\s+(.{2,80})$/i);
  const company =
    field(visible, "company(?: name)?|employer|organisation|organization") ||
    hiring?.[1] ||
    at?.[2] ||
    "Employer unconfirmed";
  const title =
    field(visible, "job title|(?:job )?role|position|designation|opening") ||
    hiring?.[2] ||
    at?.[1] ||
    "Role unconfirmed";
  const location =
    field(visible, "(?:job )?locations?|city|based in") ||
    (/\bremote\b/i.test(visible) ? "Remote" : "");
  const description = (
    visible.split(
      /(?:^|\n)\s*(?:jd|job description|description)\s*[:=-]\s*/i,
    )[1] || visible
  )
    .replace(
      /^(?:apply|application|form|google form)(?: link)?\s*[:=-]\s*$/gim,
      "",
    )
    .trim();
  const parsed = listingSchema.safeParse({
    company,
    title,
    description: description.length >= 30 ? description : visible,
    location,
    salary: "",
    deadline: "",
    url,
    applyUrl,
    formUrl,
    mode: /hybrid/i.test(location)
      ? "Hybrid"
      : /remote/i.test(location)
        ? "Remote"
        : "Unspecified",
    type: "Unspecified",
  });
  if (!parsed.success) return;
  return {
    ...parsed.data,
    type: earlyCareer(parsed.data) ?? "Unspecified",
    source: "Telegram",
    viaTelegram: true,
    id: randomUUID(),
    published,
    added: iso(),
    questions: [],
  };
}

const entity = z.object({ type: z.string(), url: z.string().optional() });
const message = z.object({
  chat: z.object({
    id: z.number().int(),
    type: z.enum(["private", "group", "supergroup", "channel"]),
  }),
  from: z
    .object({ id: z.number().int(), is_bot: z.boolean().optional() })
    .optional(),
  date: z.number().int().positive(),
  text: z.string().max(12000).optional(),
  caption: z.string().max(12000).optional(),
  entities: z.array(entity).optional(),
  caption_entities: z.array(entity).optional(),
  forward_origin: z.unknown().optional(),
});
const updateSchema = z.object({
  update_id: z.number().int(),
  message: message.optional(),
  channel_post: message.optional(),
});

export async function receiveTelegram(input: unknown) {
  const update = updateSchema.safeParse(input);
  if (!update.success) return;
  const { update_id: id } = update.data;
  const post = update.data.message ?? update.data.channel_post;
  if (
    !post ||
    post.from?.is_bot ||
    Math.abs(Date.now() - post.date * 1000) > 86400000
  )
    return;
  const chat = String(post.chat.id);
  const privateChat = post.chat.type === "private";
  if (privateChat && post.from?.id !== post.chat.id) return;
  const text = post.text ?? post.caption ?? "";
  const token = text.match(/^\/start ([A-Za-z0-9_-]{32})$/)?.[1];
  if (privateChat && token && !post.forward_origin) {
    const paired = await transaction((query) =>
      query(
        `update job_agent.telegram set peer=$1,pairing=null,expires=null
      where pairing=$2 and expires>now() and peer is null and not exists (select 1 from job_agent.telegram where peer=$1) returning owner`,
        [chat, pairHash(token)],
      ),
    );
    if (paired.length)
      await bot("sendMessage", {
        chat_id: chat,
        text: "Rolelane connected. Private job alerts only. /stop disconnects this account.",
      });
    return;
  }
  const bindings = await transaction((query) =>
    query<Connection>(
      `select owner,peer,channels,alerts from job_agent.telegram where peer is not null and ${privateChat ? "peer=$1" : "$1=any(channels)"}`,
      [chat],
    ),
  );
  if (
    privateChat &&
    bindings.length &&
    text === "/stop" &&
    !post.forward_origin
  )
    return disconnectTelegram(bindings[0].owner);
  if (!bindings.length) return;
  const hidden = (post.entities ?? post.caption_entities ?? []).flatMap(
    (item) => (item.type === "text_link" && item.url ? [item.url] : []),
  );
  const posting = parseAlert(text, hidden, iso(post.date * 1000));
  if (!posting) return;
  for (const binding of bindings) {
    const { owner, peer } = binding;
    if (!peer || (!privateChat && !(await authorized(chat, peer)))) continue;
    const { payload, revision } = await load(owner);
    const current = await connection(owner);
    if (
      current?.peer !== peer ||
      (!privateChat && !current.channels.includes(chat))
    )
      continue;
    if (
      payload.telegramSeen?.includes(id) ||
      payload.jobs.some((job) => duplicate(job, posting))
    )
      continue;
    if (
      !privateChat &&
      (!earlyCareer(posting) ||
        evaluate(posting, payload.profile, payload.preferences).conflicts
          .length)
    )
      continue;
    await reserve(owner, "Telegram", 1, 120, 3000, 3600);
    const job = newJob({ ...posting, id: randomUUID() });
    queueDraft(payload, job);
    if (
      job.company === "Employer unconfirmed" ||
      job.title === "Role unconfirmed" ||
      !earlyCareer(job)
    )
      job.automation = {
        state: "review",
        reason: "Check the employer, role and career level.",
      };
    payload.jobs.unshift(job);
    payload.telegramSeen = [id, ...(payload.telegramSeen ?? [])].slice(0, 512);
    await save(owner, revision, payload);
    if (job.automation?.state !== "queued") await sendAlert(owner, job);
  }
}
