import { createHash } from "node:crypto";
import { z } from "zod";
import {
  earlyCareer,
  experienceBand,
  indiaEligibility,
  techFamily,
} from "../domain/eligibility.ts";
import { termsIn } from "../domain/evaluation.ts";
import {
  employers,
  openingSchema,
  parseOpenings,
  publicContract,
  type Opening,
} from "../domain/public-jobs.ts";
import {
  publicSources,
  sourceKey,
  sourceUrl,
  type PublicSource,
} from "../domain/public-sources.ts";
import { Problem, type Posting } from "../domain/workspace.ts";
import { readVendor, type BoardPage } from "./boards.ts";
import { boardUrl, parsePosting } from "./discovery.ts";
import { publicText } from "./catalog.ts";
import { sitemapPage } from "./career-sitemap.ts";
import { parseFeed, portalSchema } from "./portals.ts";

export function indexedOpening(
  board: PublicSource,
  posting: Posting,
  team = "",
): Opening | undefined {
  const id = board.provider === "Portal" ? posting.url : posting.remoteId;
  if (!id || posting.closed || posting.url !== sourceUrl(board, id)) return;
  const { title, description, deadline, published, url } = posting;
  const parts = posting.location.split(/,\s*/);
  const location = parts.includes("India")
    ? [
        ...new Set([
          ...parts.filter((part) => !["India", "IN", "IND", ""].includes(part)),
          "India",
        ]),
      ].join(", ")
    : posting.location;
  if (deadline && deadline < new Date().toISOString().slice(0, 10)) return;
  if (indiaEligibility(location, description) !== "eligible") return;
  const family = techFamily(title, description, team);
  if (!family) return;
  const origin = { board: sourceKey(board), id };
  const level = earlyCareer(posting);
  const identity = createHash("sha256")
    .update(JSON.stringify([origin.board, id]))
    .digest("hex");
  return openingSchema.parse({
    key: `index-${BigInt(`0x${identity.slice(0, 32)}`)}`,
    origin,
    family,
    company: board.name,
    title,
    location,
    url,
    deadline,
    posted: published,
    updated: "",
    india: true,
    team: team.slice(0, 120),
    mode: posting.mode === "Unspecified" ? "" : posting.mode,
    level: level ?? "",
    experience: !level ? experienceBand(title, description) : undefined,
    contract: publicContract(title) ?? posting.type,
    skills: termsIn(`${title}\n${description.split(/equal opportunity/i)[0]}`),
  });
}

export const indexBoards: PublicSource[] = [
  ...employers.map(({ slug, name, url }) => ({
    provider: "Greenhouse" as const,
    slug,
    name,
    template: url,
  })),
  ...publicSources,
];

const legacy = (board: PublicSource) =>
  board.provider === "Greenhouse"
    ? employers.find((item) => item.slug === board.slug)
    : undefined;
export const feedKey = (board: PublicSource) =>
  legacy(board)?.slug ?? sourceKey(board);

export type IndexPage = {
  jobs: Opening[];
  next?: number;
  partial?: boolean;
  etag?: string;
  unchanged?: boolean;
};

export class FeedLimit extends Error {
  after: number;
  constructor(header: string | null) {
    super("Employer feed is rate limited");
    const seconds =
      header && /^\d+$/.test(header)
        ? Number(header)
        : (Date.parse(header ?? "") - Date.now()) / 1000;
    this.after = Number.isFinite(seconds) ? Math.max(60, seconds) : 900;
  }
}

const unchanged = Symbol("unchanged");
const records = z.array(z.record(z.string(), z.unknown())).max(50000);
async function readRows(
  board: PublicSource,
  offset: number,
  load: (url: string, init?: RequestInit) => Promise<string>,
  id?: string,
): Promise<BoardPage> {
  const { provider, slug } = board;
  if (provider === "Portal") {
    if (board.feed?.format === "Sitemap")
      return sitemapPage(
        board,
        offset,
        (response) => {
          if (response.status === 429)
            throw new FeedLimit(response.headers.get("retry-after"));
        },
        id,
      );
    const portal = portalSchema.parse({
      ...board.feed,
      company: board.name,
      slug,
    });
    return parseFeed(portal, await load(portal.url)).map((row) => ({
      ...row,
      id: createHash("sha256").update(row.jobUrl).digest("hex"),
    }));
  }
  if (
    provider === "Greenhouse" ||
    provider === "Ashby" ||
    provider === "Lever"
  ) {
    const url = new URL(boardUrl(board, id));
    if (provider === "Greenhouse" && !id && !legacy(board)) url.search = "";
    const data = JSON.parse(await load(url.href));
    return records.parse(
      id && provider !== "Ashby"
        ? [data]
        : provider === "Lever"
          ? data
          : data.jobs,
    );
  }
  return readVendor(board, id, offset, {
    india: true,
    load: async (url, init) => JSON.parse(await load(url, init)),
  });
}

export async function readIndexPage(
  board: PublicSource,
  offset = 0,
  previousTag?: string,
): Promise<IndexPage> {
  let etag: string | undefined;
  const load = (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (!offset && previousTag && !init.method)
      headers.set("If-None-Match", previousTag);
    return publicText(url, 24000000, { ...init, headers }, (response) => {
      if (response.status === 429)
        throw new FeedLimit(response.headers.get("Retry-After"));
      if (response.status === 304 && previousTag) throw unchanged;
      etag = response.headers.get("etag") ?? undefined;
    });
  };
  let result: BoardPage;
  try {
    result = await readRows(board, offset, load);
  } catch (error) {
    if (error === unchanged)
      return { jobs: [], etag: previousTag, unchanged: true };
    throw error;
  }
  const page = Array.isArray(result) ? { rows: result } : result;
  const primary = legacy(board);
  if (primary) {
    const { jobs } = parseOpenings(primary, { jobs: page.rows });
    return { jobs, etag, partial: jobs.length !== page.rows.length };
  }
  const jobs = new Map<string, Opening>();
  let partial = !!page.partial;
  for (const item of page.rows) {
    const posting = parsePosting(board, item, true);
    if (
      !posting ||
      sourceUrl(
        board,
        board.provider === "Portal" ? posting.url : (posting.remoteId ?? ""),
      ) !== posting.url
    ) {
      partial = true;
      continue;
    }
    const team =
      item &&
      typeof item === "object" &&
      "team" in item &&
      typeof item.team === "string"
        ? item.team
        : "";
    const job = indexedOpening(board, posting, team);
    if (job) {
      const prior = jobs.get(job.key);
      if (prior && prior.location !== job.location) {
        job.location = [
          ...new Set([
            ...prior.location.split(", "),
            ...job.location.split(", "),
          ]),
        ]
          .join(", ")
          .slice(0, 600);
      }
      jobs.set(job.key, job);
    }
  }
  return {
    jobs: [...jobs.values()],
    next: page.next,
    partial,
    etag: offset || page.next || partial ? undefined : etag,
  };
}

export async function indexDetail(board: PublicSource, job: Opening) {
  if (
    !job.origin ||
    job.origin.board !== sourceKey(board) ||
    sourceUrl(board, job.origin.id) !== job.url
  )
    return null;
  const result = await readRows(
    board,
    0,
    (url, init) => publicText(url, 24000000, init),
    job.origin.id,
  );
  for (const row of Array.isArray(result) ? result : result.rows) {
    const posting = parsePosting(board, row);
    if (!posting || posting.incomplete || posting.url !== job.url) continue;
    const current = indexedOpening(board, posting, job.team);
    if (!current || current.key !== job.key)
      throw new Problem("The employer posting has changed.", 410);
    return { job: current, description: posting.description, questions: [] };
  }
  return null;
}
