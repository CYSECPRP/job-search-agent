import { convert } from "html-to-text";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { questionFields } from "../domain/application.ts";
import { evaluate } from "../domain/evaluation.ts";
import {
  addEvent,
  boardSchema,
  iso,
  listingSchema,
  newJob,
  Problem,
  type Board,
  type Job,
  type Listing,
  type Posting,
  type Question,
  type Workspace,
} from "../domain/workspace.ts";
import { localMode } from "./store.ts";

export const boardKey = (board: Board) => `${board.provider}:${board.slug}`;
export function registry(personal: Board[] = []) {
  const config =
    process.env.JOB_AGENT_BOARDS ??
    (localMode() ? "Greenhouse:cloudflare,Greenhouse:stripe" : "");
  const enabled = config
    .split(",")
    .filter(Boolean)
    .map((value) => {
      const [provider, slug] = value.trim().split(":");
      return boardSchema.parse({ provider, slug });
    });
  if (localMode())
    for (const board of personal) {
      if (!enabled.some((item) => boardKey(item) === boardKey(board)))
        enabled.push(boardSchema.parse(board));
    }
  return enabled;
}

function boardUrl(board: Board, id?: string) {
  boardSchema.parse(board);
  if (id && !/^[\w-]{1,100}$/.test(id)) throw new Problem("Invalid job ID.");
  if (board.provider === "Greenhouse")
    return `https://boards-api.greenhouse.io/v1/boards/${board.slug}/jobs${id ? `/${id}?questions=true` : "?content=true"}`;
  if (board.provider === "Lever")
    return `https://api.lever.co/v0/postings/${board.slug}${id ? `/${id}` : ""}?mode=json`;
  return `https://api.ashbyhq.com/posting-api/job-board/${board.slug}?includeCompensation=true`;
}

export function resolveLink(input: string, boards = registry()) {
  const url = new URL(input);
  const [slug, part, last] = url.pathname.split("/").filter(Boolean);
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    return;
  const provider =
    ["boards.greenhouse.io", "job-boards.greenhouse.io"].includes(
      url.hostname,
    ) && part === "jobs"
      ? "Greenhouse"
      : url.hostname === "jobs.lever.co"
        ? "Lever"
        : url.hostname === "jobs.ashbyhq.com"
          ? "Ashby"
          : "";
  const board = boards.find(
    (item) =>
      item.provider === provider &&
      item.slug.toLowerCase() === slug?.toLowerCase(),
  );
  const id = provider === "Greenhouse" ? last : part;
  if (board && id && /^[\w-]{1,100}$/.test(id)) return { board, id };
}

function canonical(input: string) {
  const url = new URL(input);
  url.hash = "";
  url.pathname = url.pathname.replace(/\/$/, "");
  for (const key of [...url.searchParams.keys()])
    if (/^(utm_|gh_src|ref$|source$|tracking)/i.test(key))
      url.searchParams.delete(key);
  url.searchParams.sort();
  return url.href;
}

const norm = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export function sameRole(left: Listing, right: Listing) {
  return (
    norm(left.company) === norm(right.company) &&
    norm(left.title) === norm(right.title)
  );
}

export function duplicate(left: Posting, right: Posting) {
  if (left.source === "Sample" || right.source === "Sample")
    return left.id === right.id;
  if (
    left.board &&
    right.board &&
    boardKey(left.board) === boardKey(right.board) &&
    left.remoteId &&
    right.remoteId
  )
    return left.remoteId === right.remoteId;
  if (left.url && right.url)
    return canonical(left.url) === canonical(right.url);
  return sameRole(left, right) && norm(left.location) === norm(right.location);
}

const string = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
const plain = (value: unknown) =>
  convert(string(value).replaceAll("&lt;", "<").replaceAll("&gt;", ">"), {
    wordwrap: false,
    selectors: [
      { selector: "a", options: { ignoreHref: true } },
      { selector: "img", format: "skip" },
    ],
  });
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const array = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

function questionList(raw: unknown): Question[] {
  return array(raw)
    .map(object)
    .filter((question) =>
      array(question.fields).some(
        (field) =>
          !["input_file", "input_hidden"].includes(string(object(field).type)),
      ),
    )
    .flatMap((question) =>
      questionFields([plain(question.label)]).map((field) => ({
        ...field,
        required: question.required === true || field.required,
      })),
    )
    .filter(
      (question) =>
        !/^(?:resume|cover letter|cv)(?:\s*\/\s*cv)?\s*\*?$/i.test(
          question.prompt,
        ),
    )
    .slice(0, 30);
}

export function parsePosting(board: Board, raw: unknown): Posting | undefined {
  const item = object(raw);
  if (item.isListed === false || item.internal_job_id === null) return;
  const categories = object(item.categories);
  const url = string(item.absolute_url ?? item.hostedUrl ?? item.jobUrl);
  const remoteId = String(
    item.id ?? url.split("/").filter(Boolean).at(-1) ?? "",
  );
  if (!url || !/^[\w-]{1,100}$/.test(remoteId)) return;
  const company =
    string(item.company_name) ||
    board.slug.charAt(0).toUpperCase() + board.slug.slice(1);
  const title = string(item.title ?? item.text);
  const location = string(
    object(item.location).name ?? categories.location ?? item.location,
  );
  const rawMode = string(item.workplaceType);
  const mode = `${rawMode} ${location}`;
  const statement = `${title} ${string(item.employmentType ?? categories.commitment)}`;
  const sections = array(item.lists)
    .map(object)
    .map((list) => `${plain(list.text)}\n${plain(list.content)}`);
  const description = [
    string(item.descriptionPlain) ||
      plain(item.content ?? item.descriptionHtml),
    ...sections,
    string(item.additionalPlain),
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 32000);
  const range = object(item.salaryRange);
  const salary =
    string(
      object(item.compensation).compensationTierSummary ??
        item.salaryDescriptionPlain,
    ) ||
    (range.min && range.max
      ? `${range.currency} ${range.min} - ${range.max} / ${range.interval}`
      : "");
  const parsed = listingSchema.safeParse({
    company,
    title,
    location,
    url,
    description,
    salary: salary.slice(0, 250),
    deadline: string(item.application_deadline).slice(0, 10),
    mode: /hybrid/i.test(mode)
      ? "Hybrid"
      : /on.?site/i.test(mode)
        ? "On-site"
        : /remote/i.test(mode)
          ? "Remote"
          : "Unspecified",
    type: /\bintern(s|ship)?\b/i.test(statement)
      ? "Internship"
      : /\b(?:grad|graduate|university|fresher|early career|entry.level|junior|campus)\b/i.test(
            statement,
          )
        ? "Graduate"
        : /contract|temporary/i.test(statement)
          ? "Contract"
          : /part.?time/i.test(statement)
            ? "Part-time"
            : /full.?time/i.test(statement)
              ? "Full-time"
              : "Unspecified",
  });
  if (!parsed.success) return;
  const rawDate = item.first_published ?? item.publishedAt ?? item.createdAt;
  const published =
    typeof rawDate === "number" ? rawDate : Date.parse(string(rawDate));
  return {
    ...parsed.data,
    id: randomUUID(),
    source: board.provider,
    board,
    remoteId,
    published: Number.isFinite(published) ? iso(published) : "",
    added: iso(),
    checked: iso(),
    questions: questionList(item.questions),
  };
}

async function readBoard(board: Board, id?: string) {
  if (!registry([board]).some((item) => boardKey(item) === boardKey(board)))
    throw new Problem(
      "This employer board is not enabled. Paste the posting instead.",
    );
  const response = await fetch(boardUrl(board, id), {
    signal: AbortSignal.timeout(15000),
    redirect: "error",
    cache: "no-store",
  });
  if (id && [404, 410].includes(response.status))
    throw new Problem("Posting is no longer available.", 410);
  if (!response.ok || !response.body)
    throw new Problem(
      `Board unavailable (${response.status}). Paste the posting instead.`,
    );
  const reader = response.body.getReader();
  const blocks: Buffer[] = [];
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > 16000000) {
      await reader.cancel();
      throw new Problem("Board too large. Use a direct posting link.");
    }
    blocks.push(Buffer.from(chunk.value));
  }
  const data: unknown = JSON.parse(Buffer.concat(blocks).toString("utf8"));
  const rows =
    id && board.provider !== "Ashby"
      ? [data]
      : z
          .array(z.unknown())
          .parse(board.provider === "Lever" ? data : object(data).jobs);
  return rows;
}

export async function fetchPosting(board: Board, id: string) {
  const rows = await readBoard(board, id);
  for (const row of rows) {
    const posting = parsePosting(board, row);
    if (posting?.remoteId === id) return posting;
  }
  throw new Problem(
    "Unable to confirm a matching job description. Paste the full posting.",
  );
}

export function revise(job: Job, posting: Listing) {
  if (job.description !== posting.description) {
    job.priorDescriptions.unshift({
      at: job.checked || job.added,
      text: job.description,
    });
    job.description = posting.description;
    addEvent(
      job,
      "note",
      "Job description changed. Review the differences before applying.",
    );
    if (job.stage === "Ready") job.stage = "Drafted";
  }
  job.checked = iso();
}

export async function scan(workspace: Workspace, read = readBoard) {
  const { preferences, profile } = workspace;
  if (!preferences.boards.length)
    throw new Problem(
      "Select at least one employer board in Search preferences.",
    );
  const messages: string[] = [];
  for (const board of preferences.boards) {
    let added = 0,
      duplicates = 0,
      skipped = 0;
    try {
      const rows = await read(board);
      const candidates: { posting: Posting; score: number }[] = [];
      for (const item of rows) {
        const raw = object(item);
        const title = string(raw.title ?? raw.text).toLowerCase();
        if (
          preferences.roles &&
          !preferences.roles
            .toLowerCase()
            .split(/[,;\n]/)
            .some((role) => role.trim() && title.includes(role.trim()))
        )
          continue;
        const posting = parsePosting(board, raw);
        if (!posting) {
          skipped++;
          continue;
        }
        if (
          preferences.types.length &&
          !preferences.types.includes(posting.type)
        )
          continue;
        if (
          preferences.modes.length &&
          !preferences.modes.includes(posting.mode)
        )
          continue;
        const existing = workspace.jobs.find((job) => duplicate(job, posting));
        if (existing) {
          duplicates++;
          continue;
        }
        const fit = evaluate(posting, profile, preferences);
        if (
          fit.conflicts.length ||
          fit.score < preferences.minimumFit ||
          !fit.titleMatch
        )
          continue;
        if (
          fit.checks.includes("India eligibility unconfirmed") ||
          fit.checks.includes("Location does not match")
        ) {
          skipped++;
          continue;
        }
        candidates.push({ posting, score: fit.score });
      }
      for (const { posting } of candidates.sort(
        (left, right) => right.score - left.score,
      )) {
        if (added >= 40 || workspace.jobs.length >= 250) {
          skipped++;
          continue;
        }
        if (!workspace.jobs.some((job) => duplicate(job, posting))) {
          workspace.jobs.push(newJob(posting));
          added++;
        }
      }
      messages.push(
        `${board.slug}: ${added} new from ${rows.length} listings, ${duplicates} already tracked${skipped ? `, ${skipped} skipped (partial)` : ""}.`,
      );
    } catch (error) {
      messages.push(
        `${board.slug}: ${error instanceof Problem ? error.message : "Source unavailable. Coverage is incomplete."}`,
      );
    }
  }
  workspace.lastScan = iso();
  workspace.reports = messages;
}
