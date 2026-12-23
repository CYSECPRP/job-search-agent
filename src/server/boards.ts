import { z } from "zod";
import { boardSchema, Problem, type Board } from "../domain/workspace.ts";
import { publicText } from "./catalog.ts";
import type { Employer } from "../domain/workspace.ts";

const registryRoot =
  "https://raw.githubusercontent.com/career-ops-hq/career-ops/main/employers/boards";
const employerCache = new Map<
  string,
  { fetched: number; entries: Employer[] }
>();
export async function findEmployer(provider: Board["provider"], query: string) {
  const term = query.toLowerCase().trim();
  const shard = `${provider.toLowerCase()}/${term[0]}`;
  if (!/^[a-z]+\/[a-z0-9]$/.test(shard))
    throw new Problem("Enter a board name starting with a letter or number.");
  let record = employerCache.get(shard);
  if (!record || Date.now() - record.fetched > 3600000) {
    let source: string;
    try {
      source = await publicText(`${registryRoot}/${shard}.ndjson`, 2000000);
    } catch (error) {
      if (error instanceof Problem && error.status === 410) return [];
      throw error;
    }
    const entries: Employer[] = [];
    for (const line of source.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const row = object(JSON.parse(line));
      const url = value(row.careers_url);
      const detected = detectBoard(url);
      const name = value(row.name);
      if (
        !row.retired &&
        name &&
        detected?.board.provider === provider &&
        row.ats === provider.toLowerCase() &&
        url.length <= 500
      )
        entries.push({ name: name.slice(0, 200), url, board: detected.board });
    }
    record = { fetched: Date.now(), entries };
    if (employerCache.size >= 32)
      employerCache.delete(employerCache.keys().next().value!);
    employerCache.set(shard, record);
  }
  return record.entries
    .filter((entry) =>
      [entry.name, entry.board.slug].some((text) =>
        text.toLowerCase().includes(term),
      ),
    )
    .slice(0, 40);
}

const value = (input: unknown) =>
  typeof input === "string" ? input.trim() : "";
const object = (input: unknown): Record<string, unknown> =>
  input && typeof input === "object" ? (input as Record<string, unknown>) : {};
const rows = z.array(z.record(z.string(), z.unknown()));
const boardPath = /^\/job\/(?:[\w+~-]+\/){0,5}[\w+~-]{1,400}$/;
const identifier = /^[\w-]{1,100}$/;
export const pagedBoard = (board: Board) =>
  board.provider === "Workday" || board.provider === "SmartRecruiters";
export type BoardPage =
  unknown[] | { rows: unknown[]; next?: number; partial?: boolean };

export function detectBoard(input: string) {
  if (!URL.canParse(input)) return;
  const url = new URL(input);
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    return;
  const host = url.hostname;
  const workday = host.match(/^([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs\.com$/);
  const path = workday
    ? url.pathname.replace(/^\/[a-z]{2}[-_][A-Z]{2}\//, "/")
    : url.pathname;
  const [slug, part, last] = path.split("/").filter(Boolean);
  const site = host.match(/^([a-z0-9-]+)\.recruitee\.com$/);
  let board: Board | undefined;
  let id: string | undefined;
  if (workday && slug) {
    board = {
      provider: "Workday",
      slug: `${workday[1]}.${workday[2]}.${slug}`,
    };
    const external = path.slice(slug.length + 1);
    if (boardPath.test(external)) id = external;
  } else if (site) {
    board = { provider: "Recruitee", slug: site[1] };
    id = slug === "o" ? part : undefined;
  } else if (
    ["jobs.smartrecruiters.com", "careers.smartrecruiters.com"].includes(host)
  ) {
    board = { provider: "SmartRecruiters", slug };
    id = part?.match(/^\d+(?=-)/)?.[0] ?? part;
  } else if (host === "apply.workable.com" && slug !== "j") {
    board = { provider: "Workable", slug };
    id = part === "j" ? last : undefined;
  } else if (
    ["boards.greenhouse.io", "job-boards.greenhouse.io"].includes(host)
  ) {
    board = { provider: "Greenhouse", slug };
    id = part === "jobs" ? last : undefined;
  } else if (host === "jobs.lever.co") {
    board = { provider: "Lever", slug };
    id = part;
  } else if (host === "jobs.ashbyhq.com") {
    board = { provider: "Ashby", slug };
    id = part;
  }
  if (!board || !boardSchema.safeParse(board).success) return;
  return {
    board,
    id: id && (identifier.test(id) || boardPath.test(id)) ? id : undefined,
  };
}

async function json(url: string, options?: RequestInit) {
  return object(JSON.parse(await publicText(url, 8000000, options)));
}

function page(
  items: Record<string, unknown>[],
  total: unknown,
  offset: number,
  size: number,
) {
  const last = offset + items.length;
  const next =
    items.length &&
    last < 50000 &&
    (Number.isFinite(total) ? last < Number(total) : items.length === size)
      ? last
      : undefined;
  return { rows: items, next };
}

export async function readVendor(
  board: Board,
  id?: string,
  offset = 0,
  options: { load?: typeof json; india?: boolean } = {},
): Promise<BoardPage> {
  const read = options.load ?? json;
  const { provider, slug } = boardSchema.parse(board);
  if (!Number.isInteger(offset) || offset < 0 || offset > 50000)
    throw new Problem("Invalid board offset.");
  if (provider === "Workday") {
    const [tenant, region, site] = slug.split(".");
    const origin = `https://${tenant}.${region}.myworkdayjobs.com`;
    const api = `${origin}/wday/cxs/${tenant}/${site}`;
    if (id) {
      if (!boardPath.test(id)) throw new Problem("Invalid Workday job path.");
      const item = object((await read(api + id)).jobPostingInfo);
      if (item.isPosted === false || item.canApply === false)
        throw new Problem("Posting is no longer available.", 410);
      return [
        {
          id,
          company_name: tenant,
          title: item.title,
          jobUrl: `${origin}/${site}${id}`,
          descriptionHtml: item.jobDescription,
          location: item.location,
          locations: item.additionalLocations,
          employmentType: item.timeType,
          publishedAt: item.startDate,
          application_deadline: item.endDate,
        },
      ];
    }
    const data = await read(`${api}/jobs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        appliedFacets: {},
        limit: 20,
        offset,
        searchText: "",
      }),
    });
    const result = page(rows.parse(data.jobPostings), data.total, offset, 20);
    return {
      ...result,
      partial:
        result.rows.some((item) => !boardPath.test(value(item.externalPath))) ||
        (!result.next && Number(data.total) > offset + result.rows.length),
      rows: result.rows.flatMap((item) => {
        const path = value(item.externalPath);
        if (!boardPath.test(path)) return [];
        const location = value(item.locationsText);
        return [
          {
            id: path,
            company_name: tenant,
            title: item.title,
            jobUrl: `${origin}/${site}${path}`,
            location: /^\d+ locations?$/i.test(location) ? "" : location,
            incomplete: true,
          },
        ];
      }),
    };
  }
  if (id && !identifier.test(id))
    throw new Problem("Invalid posting identifier.");
  if (provider === "SmartRecruiters") {
    const base = `https://api.smartrecruiters.com/v1/companies/${slug}/postings`;
    const data = await read(
      id
        ? `${base}/${id}`
        : `${base}?limit=100&offset=${offset}&status=PUBLIC${options.india ? "&country=in" : ""}`,
    );
    const result = id
      ? { rows: [data], next: undefined }
      : page(rows.parse(data.content), data.totalFound, offset, 100);
    return {
      ...result,
      partial:
        result.rows.some((item) => !identifier.test(String(item.id ?? ""))) ||
        (!id &&
          !result.next &&
          Number(data.totalFound) > offset + result.rows.length),
      rows: result.rows.flatMap((item) => {
        const key = String(item.id ?? "");
        if (
          !identifier.test(key) ||
          item.active === false ||
          item.visibility === "INTERNAL"
        )
          return [];
        const location = object(item.location);
        const descriptionHtml = Object.values(
          object(object(item.jobAd).sections),
        )
          .map((section) => value(object(section).text))
          .join("\n");
        return [
          {
            id: key,
            company_name: value(object(item.company).name) || slug,
            title: item.name,
            jobUrl: `https://jobs.smartrecruiters.com/${slug}/${key}`,
            descriptionHtml,
            incomplete: !id && !descriptionHtml.trim(),
            location: location.city,
            country: value(location.country).toUpperCase(),
            isRemote: location.remote === true,
            workplaceType: location.hybrid === true ? "Hybrid" : "",
            team: value(object(item.department).label),
            employmentType:
              object(item.experienceLevel).id === "internship"
                ? "Internship"
                : object(item.typeOfEmployment).label,
            publishedAt: item.releasedDate,
            applyUrl: item.applyUrl,
          },
        ];
      }),
    };
  }
  if (provider === "Workable") {
    const data = await read(
      `https://apply.workable.com/api/v1/widget/accounts/${slug}?details=true`,
    );
    return rows.parse(data.jobs).flatMap((item) => {
      const code =
        value(item.shortcode) ||
        value(item.shortlink ?? item.url).match(/\/j\/([\w-]+)/)?.[1];
      if (!code || !identifier.test(code)) return [];
      return [
        {
          id: code,
          title: item.title,
          jobUrl: `https://apply.workable.com/${slug}/j/${code}/`,
          location: item.city,
          country: item.country,
          locations: Array.isArray(item.locations)
            ? item.locations.map((place) => {
                const location = object(place);
                return {
                  name: value(location.city) || value(location.name),
                  country:
                    value(location.country) || value(location.countryCode),
                };
              })
            : [],
          isRemote: item.remote === true || item.telecommuting === true,
          descriptionHtml: [item.description, item.requirements, item.benefits]
            .map(value)
            .join("\n"),
          employmentType: item.employment_type,
          publishedAt: item.published_on ?? item.created_at,
        },
      ];
    });
  }
  if (provider !== "Recruitee")
    throw new Problem("Unrecognized employer connector.");
  const origin = `https://${slug}.recruitee.com`;
  const data = await read(`${origin}/api/offers/`);
  return rows.parse(data.offers).flatMap((item) => {
    const code =
      value(item.slug) || value(item.careers_url).match(/\/o\/([\w-]+)/)?.[1];
    if (!code || !identifier.test(code)) return [];
    return [
      {
        id: code,
        title: item.title,
        jobUrl: `${origin}/o/${code}`,
        location: item.location ?? item.city,
        country: item.country,
        locations: item.locations,
        isRemote: item.remote,
        descriptionHtml: [item.description, item.requirements]
          .map(value)
          .join("\n"),
        employmentType: item.employment_type_code,
        publishedAt: item.published_at,
      },
    ];
  });
}
