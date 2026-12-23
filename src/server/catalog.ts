import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  nativeNames,
  references,
  type Reference,
  type VersionReport,
} from "../domain/catalog.ts";

export async function referenceReport(
  project: Reference,
): Promise<VersionReport> {
  const reference = references[project];
  const root = `https://api.github.com/repos/${reference.repo}`;
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Rolelane",
  };
  try {
    const [versionText, treeText] = await Promise.all([
      publicText(`${root}/releases/latest`, 1600000, { headers }),
      publicText(`${root}/git/trees/HEAD?recursive=1`, 9000000, { headers }),
    ]);
    const version = z
      .string()
      .regex(/^[a-zA-Z0-9_.-]{1,80}$/)
      .parse(JSON.parse(versionText).tag_name);
    const data = z
      .object({
        truncated: z.literal(false),
        tree: z.array(z.object({ path: z.string() })),
      })
      .parse(JSON.parse(treeText));
    const tools: string[] = [],
      missing: string[] = [];
    const known = nativeNames(project);
    for (const { path } of data.tree) {
      const mode =
        project === "career"
          ? path.match(/^modes\/((?:interview\/)?[a-z][a-z-]+)\.md$/)?.[1]
          : path.match(/^\.claude\/commands\/([a-z_-]+)\.md$/)?.[1];
      if (mode && !known.has(mode)) missing.push(mode);
      if (
        /^(?:providers\/[a-z0-9][\w-]*\.mjs|[a-z0-9][\w-]*\.mjs|tools\/[a-z0-9][\w-]*\.py|salary_lookup\.py|plugins-registry\/[\w.-]+\.json|templates-registry\/[\w.-]+\.json)$/.test(
          path,
        )
      )
        tools.push(path);
    }
    return { project, version, tools: tools.slice(0, 800), missing };
  } catch {
    return {
      project,
      version: "Unavailable",
      tools: [],
      missing: [],
      unavailable: true,
    };
  }
}
import {
  day,
  iso,
  listingSchema,
  mapSearchSchema,
  Problem,
  type Posting,
  type Workspace,
} from "../domain/workspace.ts";

export async function publicText(
  url: string,
  limit: number,
  request: RequestInit = {},
  inspect?: (response: Response) => void,
) {
  const response = await fetch(url, {
    ...request,
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
    redirect: request.redirect === "manual" && inspect ? "manual" : "error",
    credentials: "omit",
  });
  inspect?.(response);
  if (!response.ok || !response.body) {
    const status = [404, 410].includes(response.status)
      ? 410
      : response.status === 429
        ? 429
        : 503;
    throw new Problem(`Source unavailable (${response.status}).`, status);
  }
  const reader = response.body.getReader();
  const blocks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Problem("Source exceeded its size limit.");
    }
    blocks.push(chunk.value);
  }
  return Buffer.concat(blocks).toString("utf8");
}

const cardSchema = z.object({
  url: listingSchema.shape.url.refine(Boolean),
  title: listingSchema.shape.title,
  employer: z.object({ name: listingSchema.shape.company }),
  listed: z.boolean().optional(),
  locations: z.array(z.string()).nullish(),
  countries: z.array(z.string()).nullish(),
  workplace: z.string().nullish(),
  employment_type: z.string().nullish(),
  posted_on: z.string().nullish(),
});

function mapPosting(raw: unknown): Posting[] {
  const parsed = cardSchema.safeParse(raw);
  if (!parsed.success || parsed.data.listed === false) return [];
  const card = parsed.data;
  const places = [
    ...new Set([...(card.locations ?? []), ...(card.countries ?? [])]),
  ];
  const published = Date.parse(card.posted_on ?? "");
  return [
    {
      id: randomUUID(),
      source: "Career-Ops Map",
      incomplete: true,
      company: card.employer.name,
      title: card.title,
      url: card.url,
      location: places.join(", ").slice(0, 250),
      added: iso(),
      published: Number.isFinite(published) ? iso(published) : "",
      type: /intern/i.test(card.employment_type ?? "")
        ? "Internship"
        : "Unspecified",
      mode: /hybrid/i.test(card.workplace ?? "")
        ? "Hybrid"
        : /remote/i.test(card.workplace ?? "")
          ? "Remote"
          : /on.?site/i.test(card.workplace ?? "")
            ? "On-site"
            : "Unspecified",
      description: "",
      deadline: "",
      salary: "",
      questions: [],
    },
  ];
}

const responseSchema = z.object({
  results: z.array(z.unknown()).max(50),
  next_cursor: z.string().max(4096).nullish(),
  catalog: z.object({ built_at: z.iso.datetime().optional() }).nullish(),
});

export async function searchMap(workspace: Workspace, more = false) {
  const input = mapSearchSchema.parse(workspace.preferences.catalog);
  const key = JSON.stringify([input.query, input.country]);
  const previous =
    workspace.mapPage?.key === key ? workspace.mapPage : undefined;
  if (more && !previous?.cursor)
    throw new Problem("No more results for these filters.");
  const since = previous?.cursor
    ? previous.since
    : (previous?.built ?? iso(Date.now() - 7 * day));
  const args = {
    query: input.query,
    candidate_country: input.country,
    first_seen_since: since,
    limit: 50,
    cursor: previous?.cursor,
  };
  const body = await publicText("https://mcp.career-ops.org/mcp", 1000000, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "MCP-Protocol-Version": "2025-06-18",
      "User-Agent": "Rolelane/3 (candidate-authorized search)",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "search_postings", arguments: args },
    }),
  });
  const { result } = z
    .object({
      result: z.object({
        isError: z.boolean().optional(),
        structuredContent: z.unknown().optional(),
        content: z.array(z.object({ text: z.string().optional() })).optional(),
      }),
    })
    .parse(JSON.parse(body));
  if (result.isError) {
    if (previous?.cursor) delete workspace.mapPage;
    throw new Problem("Map declined the search. Check filters or try later.");
  }
  let data = result.structuredContent;
  for (const item of result.content ?? []) {
    if (data || !item.text) continue;
    try {
      const parsed = JSON.parse(item.text);
      if (parsed?.results || parsed?.paused) data = parsed;
    } catch {
      continue;
    }
  }
  if (z.object({ paused: z.literal(true) }).safeParse(data).success)
    throw new Problem("Map service is paused.");
  const page = responseSchema.parse(data);
  const postings = page.results.flatMap(mapPosting);
  return {
    postings,
    skipped: page.results.length - postings.length,
    page: {
      key,
      since,
      cursor: page.next_cursor || undefined,
      built: page.catalog?.built_at,
      checked: iso(),
      next: iso(Date.now() + 15 * 60000),
    },
  };
}
