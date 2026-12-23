import { convert } from "html-to-text";
import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import { hasApplied, pending, questionFields } from "../domain/application.ts";
import { earlyCareer, securityTie } from "../domain/eligibility.ts";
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
import { portals, portalRows } from "./portals.ts";
import { searchMap } from "./catalog.ts";
import { readExports } from "./companion.ts";
import {
  detectBoard,
  pagedBoard,
  readVendor,
  type BoardPage,
} from "./boards.ts";

export const boardKey = (board: Board) => `${board.provider}:${board.slug}`;
const portalId = (url: string) =>
  createHash("sha256").update(canonical(url)).digest("hex");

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
    })
    .filter((board) => board.provider !== "Portal");
  for (const item of portals())
    enabled.push(boardSchema.parse({ provider: "Portal", slug: item.slug }));
  if (localMode())
    for (const board of personal) {
      if (
        board.provider !== "Portal" &&
        !enabled.some((item) => boardKey(item) === boardKey(board))
      )
        enabled.push(boardSchema.parse(board));
    }
  return enabled;
}

export function boardUrl(board: Board, id?: string) {
  boardSchema.parse(board);
  if (board.provider === "Portal") {
    const portal = portals().find((item) => item.slug === board.slug);
    if (!portal) throw new Problem("This employer portal is not enabled.");
    return portal.url;
  }
  if (id && !/^[\w-]{1,100}$/.test(id)) throw new Problem("Invalid job ID.");
  if (board.provider === "Greenhouse")
    return `https://boards-api.greenhouse.io/v1/boards/${board.slug}/jobs${id ? `/${id}?questions=true` : "?content=true"}`;
  if (board.provider === "Lever")
    return `https://api.lever.co/v0/postings/${board.slug}${id ? `/${id}` : ""}?mode=json`;
  return `https://api.ashbyhq.com/posting-api/job-board/${board.slug}?includeCompensation=true`;
}

export function resolveLink(input: string, boards = registry()) {
  const url = new URL(input);
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    return;
  const portal = portals().find(
    (item) =>
      new URL(item.url).origin === url.origin &&
      boards.some(
        (board) => board.provider === "Portal" && board.slug === item.slug,
      ),
  );
  if (portal)
    return {
      board: { provider: "Portal" as const, slug: portal.slug },
      id: portalId(url.href),
    };
  const detected = detectBoard(input);
  if (!detected?.id) return;
  const board = boards.find(
    (item) =>
      boardKey(item).toLowerCase() === boardKey(detected.board).toLowerCase(),
  );
  if (board) return { board, id: detected.id };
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
  const links = (posting: Posting) =>
    [posting.url, posting.applyUrl, posting.formUrl]
      .filter(Boolean)
      .map((value) => canonical(value!));
  if (left.url && right.url)
    return links(left).some((value) => links(right).includes(value));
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

export function parsePosting(
  board: Board,
  raw: unknown,
  allowSummary = false,
): Posting | undefined {
  const item = object(raw);
  if (item.isListed === false || item.internal_job_id === null) return;
  const categories = object(item.categories);
  const url = string(item.absolute_url ?? item.hostedUrl ?? item.jobUrl);
  const remoteId = String(
    item.id ?? url.split("/").filter(Boolean).at(-1) ?? "",
  );
  if (
    !url ||
    !(board.provider === "Workday"
      ? remoteId.startsWith("/job/") && remoteId.length <= 600
      : /^[\w-]{1,100}$/.test(remoteId))
  )
    return;
  const company =
    string(item.company_name) ||
    board.slug.charAt(0).toUpperCase() + board.slug.slice(1);
  const title = string(item.title ?? item.text);
  const places = [
    item.location,
    categories.location,
    ...array(categories.allLocations),
    ...array(item.secondaryLocations),
    ...array(item.locations),
    ...array(item.offices),
    object(item.address).postalAddress,
  ];
  const locations = places.flatMap((place) => {
    const value = object(place);
    const address = object(object(value.address).postalAddress);
    return [
      string(place),
      string(value.name ?? value.location ?? value.addressLocality),
      string(
        value.country ??
          value.countryCode ??
          value.addressCountry ??
          address.addressCountry,
      ),
    ].filter(Boolean);
  });
  if (string(item.country)) locations.push(string(item.country));
  if (locations.some((value) => /^(?:IN|IND)$/.test(value)))
    locations.unshift("India");
  const location = [...new Set(locations)].join(", ").slice(0, 250);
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
  const incomplete =
    ((pagedBoard(board) || board.provider === "Portal") &&
      item.incomplete === true) ||
    (allowSummary && description.trim().length < 30);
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
    applyUrl: string(item.applyUrl) || undefined,
    description: incomplete
      ? "Full description pending a direct employer check."
      : description,
    salary: salary.slice(0, 250),
    deadline: string(item.application_deadline).slice(0, 10),
    mode: /hybrid/i.test(mode)
      ? "Hybrid"
      : /on.?site/i.test(mode)
        ? "On-site"
        : /remote|work from home/i.test(mode) || item.isRemote === true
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
    ...(incomplete ? { description: "", incomplete: true } : {}),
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

const feedsCache = new Map<
  string,
  { expires: number; data: Promise<BoardPage> }
>();
function readBoard(board: Board, id?: string, offset = 0): Promise<BoardPage> {
  if (id || localMode()) return requestBoard(board, id, offset);
  const key = `${boardKey(board)}:${offset}`;
  const cached = feedsCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;
  for (const [name, value] of feedsCache)
    if (value.expires <= Date.now()) feedsCache.delete(name);
  const data = requestBoard(board, undefined, offset);
  feedsCache.set(key, { expires: Date.now() + 60000, data });
  return data;
}

async function requestBoard(
  board: Board,
  id?: string,
  offset = 0,
): Promise<BoardPage> {
  if (!registry([board]).some((item) => boardKey(item) === boardKey(board)))
    throw new Problem(
      "This employer board is not enabled. Paste the posting instead.",
    );
  if (
    pagedBoard(board) ||
    board.provider === "Workable" ||
    board.provider === "Recruitee"
  )
    return readVendor(board, id, offset);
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
  const source = Buffer.concat(blocks).toString("utf8");
  if (board.provider === "Portal")
    return portalRows(board.slug, source).map((row) => ({
      ...row,
      id: portalId(row.jobUrl),
    }));
  const data: unknown = JSON.parse(source);
  const rows =
    id && board.provider !== "Ashby"
      ? [data]
      : z
          .array(z.unknown())
          .parse(board.provider === "Lever" ? data : object(data).jobs);
  return rows;
}

export async function fetchPosting(board: Board, id: string) {
  const page = await readBoard(board, id);
  const rows = Array.isArray(page) ? page : page.rows;
  for (const row of rows) {
    const posting = parsePosting(board, row);
    if (posting?.remoteId === id && !posting.incomplete) return posting;
  }
  throw new Problem(
    "Unable to confirm a matching job description. Paste the full posting.",
  );
}

export function revise(job: Job, posting: Listing) {
  if (job.description !== posting.description) {
    delete job.verifiedAt;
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

export function queueDraft(workspace: Workspace, job: Job) {
  if (
    hasApplied(job) ||
    pending(job) ||
    job.stage === "Hidden" ||
    job.source === "Sample"
  )
    return;
  if (job.incomplete && !job.board && job.url && job.source !== "Telegram") {
    const link = resolveLink(job.url, workspace.preferences.boards);
    if (link) {
      job.board = link.board;
      job.remoteId = link.id;
    }
  }
  if (
    job.incomplete &&
    job.board &&
    job.board.provider !== "Portal" &&
    workspace.preferences.boards.some(
      (board) => boardKey(board) === boardKey(job.board!),
    ) &&
    workspace.preferences.autoDraft &&
    !workspace.sample
  ) {
    job.automation = {
      state: "queued",
      reason: "Checking the full employer posting.",
    };
    return;
  }
  const fit = evaluate(job, workspace.profile, workspace.preferences);
  const reason =
    (job.missingSince
      ? "Missing from the latest complete feed. Recheck the employer posting."
      : "") ||
    (job.incomplete
      ? "Complete the listing with the original employer description."
      : "") ||
    (job.source === "Telegram" &&
    (job.title === "Role unconfirmed" ||
      job.company === "Employer unconfirmed" ||
      !earlyCareer(job))
      ? "Check the employer, role and career level."
      : "") ||
    fit.conflicts[0] ||
    fit.flags[0] ||
    ((job.board ||
      ["Imported", "LinkedIn alert", "Career-Ops Map"].includes(job.source)) &&
    !job.incomplete &&
    ((workspace.preferences.earlyTech && !earlyCareer(job)) ||
      !fit.titleMatch ||
      fit.score < workspace.preferences.minimumFit)
      ? "Full posting outside the current search."
      : "") ||
    fit.checks.find((check) =>
      /eligibility unconfirmed|Location does not match|Work arrangement/.test(
        check,
      ),
    );
  if (reason) job.automation = { state: "review", reason };
  else if (workspace.preferences.autoDraft && !workspace.sample)
    job.automation = { state: "queued" };
  else delete job.automation;
}

export function refreshTracked(
  workspace: Workspace,
  job: Job,
  latest: Posting,
) {
  if (hasApplied(job) || pending(job) || job.stage === "Hidden") return;
  if (
    job.incomplete &&
    !job.kits.length &&
    latest.board &&
    !latest.incomplete &&
    duplicate(job, latest)
  ) {
    const previous = job.source;
    Object.assign(job, latest, { id: job.id, added: job.added, closed: false });
    delete job.incomplete;
    delete job.verifiedAt;
    delete job.missingSince;
    addEvent(
      job,
      "note",
      `Full employer posting confirmed from ${latest.source}. Original discovery: ${previous}.`,
    );
    queueDraft(workspace, job);
    return;
  }
  if (!job.board) return;
  if (latest.incomplete) return;
  if (
    job.title !== latest.title ||
    job.url !== latest.url ||
    job.company !== latest.company
  ) {
    job.automation = {
      state: "review",
      reason: "Posting identity changed. Check the employer page.",
    };
    delete job.verifiedAt;
    job.closed = true;
    if (job.stage === "Ready") job.stage = "Drafted";
    return;
  }
  const changed =
    !!job.missingSince ||
    job.salary !== latest.salary ||
    job.description !== latest.description ||
    job.location !== latest.location ||
    job.deadline !== latest.deadline ||
    job.applyUrl !== latest.applyUrl ||
    job.mode !== latest.mode ||
    job.type !== latest.type ||
    job.closed;
  revise(job, latest);
  if (!changed) return;
  const differences = (
    ["salary", "location", "type", "mode", "deadline", "applyUrl"] as const
  ).filter((key) => job[key] !== latest[key]);
  if (differences.length)
    addEvent(
      job,
      "note",
      `Employer update: ${differences.map((key) => (key === "applyUrl" ? "Application link changed" : `${key}: ${job[key] || "unspecified"} to ${latest[key] || "unspecified"}`)).join("; ")}.`,
    );
  delete job.missingSince;
  delete job.incomplete;
  delete job.verifiedAt;
  Object.assign(job, {
    location: latest.location,
    mode: latest.mode,
    type: latest.type,
    deadline: latest.deadline,
    salary: latest.salary,
    applyUrl: latest.applyUrl,
    closed: false,
  });
  if (job.stage === "Ready") job.stage = "Drafted";
  if (job.kits[0]?.engine === "Edited")
    job.automation = {
      state: "review",
      reason:
        "Employer posting changed. Compare the new terms with your edited version.",
    };
  else queueDraft(workspace, job);
}

export function importLeads(workspace: Workspace, postings: Posting[]) {
  let added = 0;
  let available = 11500000 - Buffer.byteLength(JSON.stringify(workspace));
  for (const posting of postings) {
    const existing = workspace.jobs.find((job) => duplicate(job, posting));
    if (existing) {
      if (existing.incomplete && posting.board && !posting.incomplete)
        refreshTracked(workspace, existing, posting);
      continue;
    }
    const job = newJob(posting);
    queueDraft(workspace, job);
    available -= Buffer.byteLength(JSON.stringify(job)) + 50;
    if (available < 0)
      throw new Problem(
        "Workspace near capacity. Export and clear older records first.",
      );
    workspace.jobs.push(job);
    added++;
  }
  return added;
}

export async function scanMap(workspace: Workspace, more = false) {
  const feeds = (workspace.feeds ??= {});
  const previous = workspace.mapPage;
  if (!workspace.preferences.catalog || (more && !previous?.cursor))
    throw new Problem("Enable Map and run a new search first.");
  if (feeds.Map?.retry && feeds.Map.retry > iso())
    throw new Problem(
      "Map is paused after a source error. Check the retry time.",
      429,
    );
  if (previous && Date.parse(previous.checked) + 1200 > Date.now())
    throw new Problem("Please space out Map requests.", 429);
  try {
    return await importMapPage(workspace, more);
  } catch (error) {
    const issue =
      error instanceof Problem ? error.message : "Map unavailable. Try later.";
    feeds.Map = {
      checked: iso(),
      failures: (feeds.Map?.failures ?? 0) + 1,
      retry: iso(Date.now() + 30 * 60000),
      issue,
    };
    return issue;
  }
}

async function importMapPage(workspace: Workspace, more: boolean) {
  const { postings, page, skipped } = await searchMap(workspace, more);
  const exclusions: Record<string, number> = {};
  const candidates = postings.filter((job) => {
    const fit = evaluate(job, workspace.profile, workspace.preferences);
    const eligible = workspace.preferences.earlyTech
      ? !/\b(?:senior|staff|director|lead|principal)\b/i.test(job.title)
      : fit.titleMatch;
    if (!fit.conflicts.length && eligible) return true;
    const reason = fit.conflicts[0] ?? "Target title or level";
    exclusions[reason] = (exclusions[reason] ?? 0) + 1;
    return false;
  });
  const added = importLeads(workspace, candidates);
  workspace.mapPage = page;
  const feeds = (workspace.feeds ??= {});
  feeds.Map = {
    checked: page.checked,
    failures: 0,
    count: postings.length + skipped,
    skipped,
    added,
    duplicates: candidates.length - added,
    exclusions,
  };
  return `Career-Ops Map: ${added} new leads, ${postings.length} usable results${skipped ? `, ${skipped} skipped` : ""}${page.cursor ? ", more available" : ""}.`;
}

export async function scan(
  workspace: Workspace,
  read = readBoard,
  owner?: string,
) {
  const { preferences, profile } = workspace;
  if (
    !preferences.boards.length &&
    !preferences.catalog &&
    !(preferences.readExports && owner)
  )
    throw new Problem(
      "Select at least one employer board in Search preferences.",
    );
  const messages: string[] = [];
  const feeds = (workspace.feeds ??= {});
  if (preferences.readExports && owner) {
    try {
      const result = await readExports(owner, workspace);
      const added = importLeads(workspace, result.postings);
      workspace.exportFiles = result.completed;
      feeds.Exports = {
        checked: iso(),
        count: result.postings.length,
        added,
        failures: 0,
        skipped: result.skipped,
        duplicates: result.postings.length - added,
      };
      messages.push(
        `Personal exports: ${added} new from ${result.read} files. ${result.skipped} skipped or deferred.`,
      );
    } catch (error) {
      const issue =
        error instanceof Problem
          ? error.message
          : "Personal exports unavailable. Check the folder and file permissions.";
      feeds.Exports = { checked: iso(), failures: 1, issue };
      messages.push(issue);
    }
  }
  if (
    preferences.catalog &&
    (!workspace.mapPage || workspace.mapPage.next <= iso()) &&
    (!feeds.Map?.retry || feeds.Map.retry <= iso())
  ) {
    messages.push(await scanMap(workspace));
  }
  let available = 11500000 - Buffer.byteLength(JSON.stringify(workspace));
  const start =
    workspace.nextBoard && workspace.nextBoard < preferences.boards.length
      ? workspace.nextBoard
      : 0;
  const batch = preferences.boards.slice(start, start + 6);
  workspace.nextBoard =
    start + batch.length < preferences.boards.length ? start + batch.length : 0;
  if (preferences.boards.length > batch.length)
    messages.push(
      `Sources ${start + 1}-${start + batch.length} of ${preferences.boards.length}. Next scan starts at ${workspace.nextBoard + 1}.`,
    );
  for (const board of batch) {
    const key = boardKey(board);
    const prior = feeds[key];
    const minimum =
      board.provider === "Portal"
        ? portals().find((item) => item.slug === board.slug)?.minutes
        : undefined;
    if (
      minimum &&
      prior &&
      Date.parse(prior.checked) + minimum * 60000 > Date.now()
    ) {
      messages.push(
        `${board.slug}: source minimum interval ${minimum} minutes.`,
      );
      continue;
    }
    if (prior?.retry && Date.parse(prior.retry) > Date.now()) {
      messages.push(
        `${board.slug}: paused after a source error. Retry at ${prior.retry}.`,
      );
      continue;
    }
    let added = 0,
      duplicates = 0,
      skipped = 0;
    try {
      const page = await read(board, undefined, prior?.offset ?? 0);
      const rows = Array.isArray(page) ? page : page.rows;
      const offset = Array.isArray(page) ? undefined : page.next;
      const candidates: { posting: Posting; score: number }[] = [];
      const present = new Set<string>();
      const exclusions: Record<string, number> = {};
      const exclude = (reason: string) => {
        exclusions[reason] = (exclusions[reason] ?? 0) + 1;
      };
      for (const item of rows) {
        const raw = object(item);
        const posting = parsePosting(board, raw);
        if (!posting) {
          skipped++;
          continue;
        }
        if (posting.remoteId) present.add(posting.remoteId);
        const existing = workspace.jobs.find((job) => duplicate(job, posting));
        if (existing) {
          refreshTracked(workspace, existing, posting);
          duplicates++;
          continue;
        }
        if (preferences.earlyTech && !earlyCareer(posting)) {
          exclude("Not early-career technology");
          continue;
        }
        if (
          !preferences.earlyTech &&
          preferences.types.length &&
          !preferences.types.includes(posting.type)
        ) {
          exclude("Employment type");
          continue;
        }
        const fit = evaluate(posting, profile, preferences);
        if (
          fit.conflicts.length ||
          (!posting.incomplete && fit.score < preferences.minimumFit) ||
          !fit.titleMatch
        ) {
          exclude(
            fit.conflicts[0] ??
              (!fit.titleMatch ? "Target title" : "Below minimum fit"),
          );
          continue;
        }
        candidates.push({ posting, score: fit.score });
      }
      if (
        !pagedBoard(board) &&
        board.provider !== "Portal" &&
        !skipped &&
        !offset &&
        !prior?.offset &&
        rows.length
      ) {
        for (const job of workspace.jobs) {
          if (
            !job.board ||
            boardKey(job.board) !== key ||
            !job.remoteId ||
            present.has(job.remoteId) ||
            job.missingSince ||
            job.closed ||
            job.stage === "Hidden" ||
            hasApplied(job) ||
            pending(job)
          )
            continue;
          job.missingSince = iso();
          delete job.verifiedAt;
          if (job.stage === "Ready") job.stage = "Drafted";
          job.automation = {
            state: "review",
            reason:
              "Absent from the last complete feed. Check the employer before applying.",
          };
          addEvent(
            job,
            "note",
            "Posting absent from the latest full feed. No closure inferred.",
          );
        }
      }
      let deferred = 0;
      for (const { posting } of candidates.sort(
        (left, right) =>
          right.score - left.score ||
          securityTie(right.posting.title) - securityTie(left.posting.title),
      )) {
        if (workspace.jobs.some((job) => duplicate(job, posting))) {
          duplicates++;
          continue;
        }
        const size = Buffer.byteLength(JSON.stringify(posting)) + 500;
        if (available < size) {
          deferred++;
          continue;
        }
        const job = newJob(posting);
        queueDraft(workspace, job);
        workspace.jobs.push(job);
        available -= size;
        added++;
      }
      feeds[key] = {
        checked: iso(),
        failures: 0,
        count: rows.length,
        added,
        duplicates,
        skipped,
        deferred,
        exclusions,
        offset,
      };
      if (offset)
        messages.push(
          `${board.slug}: partial feed. Next scan continues at row ${offset + 1}.`,
        );
      if (deferred)
        messages.push(
          `${board.slug}: ${deferred} matches deferred at capacity. Clear older jobs and rescan.`,
        );
      messages.push(
        `${board.slug}: ${added} new from ${rows.length} listings, ${duplicates} already tracked${skipped ? `, ${skipped} skipped (partial)` : ""}.`,
      );
    } catch (error) {
      const failures = Math.min((prior?.failures ?? 0) + 1, 7);
      const issue =
        error instanceof Problem
          ? error.message
          : "Source unavailable. Coverage is incomplete.";
      feeds[key] = {
        checked: iso(),
        offset: prior?.offset,
        failures,
        issue,
        retry: iso(Date.now() + Math.min(3600000, 60000 * 2 ** (failures - 1))),
      };
      messages.push(`${board.slug}: ${issue}`);
    }
  }
  workspace.lastScan = iso();
  workspace.reports = messages;
}
