import PostalMime from "postal-mime";
import { Parser } from "htmlparser2";
import { parse } from "csv-parse/browser/esm/sync";
import { z } from "zod";
import { hasApplied, pending } from "./application.ts";
import { literal } from "./evaluation.ts";
import { markdownLeads } from "./exchange.ts";
import { replySuggestion } from "./coach.ts";
import { iso, outcomes, Problem, type Workspace } from "./workspace.ts";
import type { Command } from "./commands.ts";

export type Lead = Extract<Command, { action: "leads" }>["leads"][number];
export type ReplyChange = Extract<
  Command,
  { action: "mailReview" }
>["changes"][number];
export type Review = {
  leads: Lead[];
  changes: ReplyChange[];
  unmatched: string[];
};
const linkPattern =
  /https:\/\/(?:[a-z0-9-]+\.)*linkedin\.com\/(?:comm\/)?jobs\/view\/(?:[\w-]+-)?(\d+)(?=[/?#\s"'<>),.]|$)/gi;
const clean = (value: unknown) =>
  typeof value === "string" ? value.replace(/[\r\n\t]+/g, " ").trim() : "";

export function pipelineRows(input: string): Lead[] {
  const source = input.replace(/^\uFEFF/, "").trim();
  if (source.length > 2000000)
    throw new Problem("Use a smaller pipeline export.");
  let records: unknown[];
  if (source.startsWith("[") || source.startsWith("{")) {
    try {
      const data = JSON.parse(source);
      records = Array.isArray(data)
        ? data
        : (data.jobs ??
          data.results ??
          data.postings ??
          (data.url || data.link || data.job_url
            ? [data]
            : Object.values(data.seen ?? data)));
    } catch {
      records = source
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    }
  } else if (
    /^\s*(?:\||[-*] .*https:|https:\/\/[^,\s]+$)/m.test(source) ||
    /\]\(https:\/\//i.test(source)
  ) {
    records = markdownLeads(source);
  } else
    records = parse(source, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      delimiter: source.split("\n")[0].includes("\t") ? "\t" : ",",
      max_record_size: 40000,
    });
  if (!Array.isArray(records) || records.length > 5000)
    throw new Problem("Choose a pipeline with up to 5,000 rows.");
  const results = new Map<string, Lead>();
  for (const record of records) {
    if (!record || typeof record !== "object") continue;
    const row = Object.fromEntries(
      Object.entries(record).map(([key, value]) => [
        key.toLowerCase(),
        clean(value),
      ]),
    );
    const url =
      row.url || row.link || row.job_url || row.joburl || row.absolute_url;
    if (
      !URL.canParse(url) ||
      !/^https:\/\//i.test(url) ||
      url.length > 1800 ||
      /^(?:applied|rejected|withdrawn|hidden|accepted|hired|skip|skipped|closed|no.response|offer.declined|interview|assessment|evaluated)$/i.test(
        row.status,
      )
    )
      continue;
    const parsed = new URL(url);
    if (parsed.username || parsed.password || parsed.port) continue;
    const title = row.title || row.role || row.position;
    const company = row.company || row.employer;
    const description = row.description || row.jd || row.descriptionplain;
    results.set(url, {
      source: "Imported",
      url,
      company: company?.slice(0, 240) || "Employer unconfirmed",
      title: title?.slice(0, 240) || "Role unconfirmed",
      location: (row.location ?? "").slice(0, 240),
      description:
        company && title && description?.length >= 30
          ? description.slice(0, 32000)
          : "",
      type: "Unspecified",
      mode: "Unspecified",
      salary: (row.salary ?? "").slice(0, 240),
      deadline: "",
    });
  }
  return [...results.values()];
}

function textAndLinks(html: string) {
  const pieces: string[] = [];
  let ignore = false;
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (["style", "script", "head"].includes(tag)) ignore = true;
      if (tag === "a" && attrs.href && !ignore) pieces.push(attrs.href);
    },
    onclosetag(tag) {
      if (["style", "script", "head"].includes(tag)) ignore = false;
    },
    ontext(text) {
      if (!ignore) pieces.push(text);
    },
  });
  parser.end(html);
  return pieces.join(" ");
}

async function messageKey(value: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function reviewMail(
  workspace: Workspace,
  inputs: string[],
): Promise<Review> {
  if (inputs.reduce((total, input) => total + input.length, 0) > 8000000)
    throw new Problem("Keep selected mail below 8 MB.");
  const messages = inputs
    .flatMap((input) =>
      input.split(
        /^From [^\r\n]+ (?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) [^\r\n]+\r?\n/gm,
      ),
    )
    .filter((item) => item.trim());
  if (messages.length > 100)
    throw new Problem("Review up to 100 messages at once.");
  const changes: ReplyChange[] = [];
  const unmatched: string[] = [];
  const seen = new Set(workspace.mailSeen);
  const leads = new Map<string, Lead>();
  for (const raw of messages) {
    if (raw.length > 2000000)
      throw new Problem("Each message must be under 2 MB.");
    const email = await PostalMime.parse(raw);
    const subject = clean(email.subject).slice(0, 240);
    const text = email.text || textAndLinks(email.html ?? "") || raw;
    const visible = `${text}\n${email.html ? textAndLinks(email.html) : ""}`;
    const links = Array.from(visible.matchAll(linkPattern));
    for (const match of links) {
      const url = `https://www.linkedin.com/jobs/view/${match[1]}`;
      if (
        !workspace.jobs.some(
          (job) => job.url.split("?")[0].replace(/\/$/, "") === url,
        )
      )
        leads.set(url, {
          url,
          source: "LinkedIn alert",
          title: `LinkedIn job ${match[1]}`,
          company: "Employer unconfirmed",
          description: "",
          location: "",
          salary: "",
          deadline: "",
          type: "Unspecified",
          mode: "Unspecified",
        });
    }
    if (links.length) continue;
    const key = await messageKey(
      email.messageId || `${subject}|${email.date}|${text}`,
    );
    if (seen.has(key)) continue;
    seen.add(key);
    const first = text
      .split(/\n(?:>|On [^\n]+ wrote:|[- ]+Original Message)/i)[0]
      .slice(0, 2000);
    const signal = `${subject} ${first}`;
    const sent = Date.parse(email.date ?? "");
    const date = Number.isFinite(sent) ? iso(sent).slice(0, 10) : "";
    const candidates = workspace.jobs.filter(
      (job) =>
        job.source !== "Sample" &&
        job.stage !== "Hidden" &&
        !pending(job) &&
        !outcomes.includes(job.stage) &&
        literal(
          `${email.from?.name} ${email.from?.address} ${signal}`,
          job.company,
        ),
    );
    const exact = candidates.filter((job) => literal(signal, job.title));
    const matches = exact.length ? exact : candidates;
    const job = matches.length === 1 ? matches[0] : undefined;
    const ack =
      /\b(?:received your application|thank you for applying|application (?:was )?received)\b/i.test(
        signal,
      );
    const stage =
      replySuggestion(signal) ??
      (ack &&
      !/interview|offer|rejection|assessment|not proceeding|unfortunately/i.test(
        signal,
      )
        ? "Applied"
        : null);
    const submitted = job?.events.find(
      (event) => event.stage === "Applied" && event.type === "stage",
    );
    if (
      !job ||
      !stage ||
      !subject ||
      !date ||
      date > iso().slice(0, 10) ||
      (submitted && date < submitted.at.slice(0, 10)) ||
      stage === job.stage ||
      (stage === "Applied") === hasApplied(job) ||
      job.stage === "Offer" ||
      (stage === "Applied" && !["Ready", "Drafted"].includes(job.stage))
    ) {
      unmatched.push(subject || "No clear application signal");
      continue;
    }
    changes.push({ id: job.id, key, stage, subject, date });
  }
  const unique = changes.filter((item) => {
    if (changes.some((other) => other !== item && other.id === item.id)) {
      unmatched.push(item.subject);
      return false;
    }
    return true;
  });
  return { leads: [...leads.values()], changes: unique, unmatched };
}

export async function gmailMessages(
  email: string,
  access: string,
  since: string,
  fetcher = fetch,
) {
  const read = async (path: string) => {
    const result = await fetcher(
      `https://gmail.googleapis.com/gmail/v1/users/me/${path}`,
      {
        headers: { Authorization: `Bearer ${access}` },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!result.ok) throw new Problem("Gmail could not read these messages.");
    return result.json();
  };
  if ((await read("profile?fields=emailAddress")).emailAddress !== email)
    throw new Problem("Wrong Gmail account.");
  const date = z.iso.date().parse(since).replaceAll("-", "/");
  const query = new URLSearchParams({
    maxResults: "25",
    fields: "messages(id),nextPageToken",
    q: `after:${date} -in:sent -in:drafts {subject:application subject:interview subject:assessment subject:offer from:jobalerts-noreply@linkedin.com}`,
  });
  const list = z
    .object({
      messages: z
        .array(z.object({ id: z.string().regex(/^[\w-]+$/) }))
        .max(25)
        .optional(),
      nextPageToken: z.string().optional(),
    })
    .parse(await read(`messages?${query}`));
  const inputs: string[] = [];
  for (const item of list.messages ?? []) {
    const record = await read(
      `messages/${item.id}?format=full&fields=id,payload(headers,mimeType,body(data),parts(mimeType,body(data),filename,parts))`,
    );
    const parts = z
      .object({
        headers: z.array(z.object({ name: z.string(), value: z.string() })),
      })
      .parse(record.payload);
    const headers = parts.headers
      .filter((field) => /^(?:from|subject|date|message-id)$/i.test(field.name))
      .map((field) => `${field.name}: ${clean(field.value)}`);
    const collect = (part: unknown, depth = 0): string[] => {
      if (!part || depth > 6) return [];
      const data = z
        .object({
          filename: z.string().optional(),
          mimeType: z.string(),
          body: z
            .object({ data: z.string().max(2600000).optional() })
            .optional(),
          parts: z.array(z.unknown()).optional(),
        })
        .parse(part);
      if (data.filename) return [];
      if (data.parts)
        return data.parts.flatMap((child) => collect(child, depth + 1));
      if (!data.body?.data || !/^text\/(?:plain|html)$/.test(data.mimeType))
        return [];
      const body = new TextDecoder().decode(
        Uint8Array.from(
          atob(data.body.data.replaceAll("-", "+").replaceAll("_", "/")),
          (char) => char.charCodeAt(0),
        ),
      );
      return [data.mimeType === "text/html" ? textAndLinks(body) : body];
    };
    inputs.push(
      `${headers.join("\r\n")}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${collect(record.payload).join("\n")}`,
    );
  }
  return { inputs, partial: !!list.nextPageToken };
}
