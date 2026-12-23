import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { detectBoard } from "./boards.ts";
import { publicText } from "./catalog.ts";
import {
  sourceFor,
  sourceKey,
  registeredSource,
  type PublicSource,
} from "../domain/public-sources.ts";
import { employers } from "../domain/public-jobs.ts";

const upstream = "career-ops-hq/career-ops";
const revision = z.string().regex(/^[a-f0-9]{40}$/);
const shard =
  /^employers\/boards\/(greenhouse|lever|ashby|smartrecruiters|workday|workable|recruitee)\/[a-z0-9]\.ndjson$/;
const registryRow = z.object({
  ats: z.string(),
  name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[^@\r\n]+$/),
  careers_url: z.string().max(500),
  contribution: z.string().max(160),
  countries: z.array(z.string()).optional(),
  retired: z.boolean().optional(),
});

export function directoryRows(text: string, provider: string) {
  const entries = new Map<
    string,
    {
      name: string;
      url: string;
      attribution: string;
      india: boolean;
      retired: boolean;
    }
  >();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const row = registryRow.parse(JSON.parse(line));
    const match = detectBoard(row.careers_url);
    if (
      !match ||
      match.id ||
      match.board.provider.toLowerCase() !== provider ||
      row.ats !== provider
    )
      continue;
    const key = sourceKey(match.board);
    if (!entries.get(key)?.retired)
      entries.set(key, {
        name: row.name,
        url: row.careers_url,
        attribution: row.contribution,
        india: row.countries?.includes("IN") ?? false,
        retired: !!row.retired,
      });
  }
  return [...entries].map(([key, entry]) => ({ key, ...entry }));
}

type Directory = {
  commit: string;
  checked: string;
  shards: Record<
    string,
    { sha: string; rows: ReturnType<typeof directoryRows> }
  >;
};

export async function syncDirectory(root: string) {
  const file = join(root, "employers.json");
  const old = await readFile(file, "utf8").then(
    (text): Directory => JSON.parse(text),
    () => undefined,
  );
  const api = `https://api.github.com/repos/${upstream}`;
  const request = { headers: { "User-Agent": "Rolelane-directory" } };
  const head = z
    .object({
      sha: revision,
      commit: z.object({ tree: z.object({ sha: revision }) }),
    })
    .parse(
      JSON.parse(await publicText(`${api}/commits/main`, 4000000, request)),
    );
  if (old?.commit === head.sha) return old;
  const tree = z
    .object({
      sha: revision,
      truncated: z.literal(false),
      tree: z.array(z.object({ path: z.string(), sha: revision })),
    })
    .parse(
      JSON.parse(
        await publicText(
          `${api}/git/trees/${head.commit.tree.sha}?recursive=1`,
          12000000,
          request,
        ),
      ),
    );
  const result: Directory = {
    commit: head.sha,
    checked: new Date().toISOString(),
    shards: {},
  };
  const files = tree.tree.filter(({ path }) => shard.test(path));
  if (!files.length) throw new Error("No compatible employer registry files");
  for (let start = 0; start < files.length; start += 3) {
    await Promise.all(
      files.slice(start, start + 3).map(async ({ path, sha }) => {
        const previous = old?.shards[path];
        if (previous?.sha === sha) {
          result.shards[path] = previous;
          return;
        }
        const text = await publicText(
          `https://raw.githubusercontent.com/${upstream}/${head.sha}/${path}`,
          2000000,
        );
        result.shards[path] = {
          sha,
          rows: directoryRows(text, path.split("/")[2]),
        };
      }),
    );
  }
  await mkdir(root, { recursive: true, mode: 0o700 });
  await writeFile(file + ".tmp", JSON.stringify(result), { mode: 0o600 });
  await rename(file + ".tmp", file);
  return result;
}

export function directoryChanges(directory: Directory) {
  const entries = Object.values(directory.shards).flatMap((item) => item.rows);
  const original = new Set(employers.map((item) => `Greenhouse:${item.slug}`));
  return {
    candidates: entries.filter(
      (item) =>
        !item.retired && !sourceFor(item.key) && !original.has(item.key),
    ),
    retired: entries.filter((item) => item.retired).map((item) => item.key),
  };
}

export function reviewedBoards(
  directory: Directory,
  input: unknown,
): PublicSource[] {
  const approvals = z
    .array(
      z.strictObject({
        key: z.string().max(200),
        name: registeredSource.shape.name,
        minutes: z.number().int().min(1).max(1440),
      }),
    )
    .max(9000)
    .parse(input);
  const { candidates, retired } = directoryChanges(directory);
  const byKey = new Map(candidates.map((row) => [row.key, row]));
  const removed = new Set(retired);
  return approvals.flatMap(({ key, name, minutes }) => {
    const row = byKey.get(key);
    if (!row || row.name !== name || removed.has(key)) return [];
    const pointer = detectBoard(row.url);
    if (!pointer || pointer.id || sourceKey(pointer.board) !== key) return [];
    const source = registeredSource.safeParse({ ...pointer.board, name });
    return source.success ? [{ ...source.data, minutes }] : [];
  });
}

if (import.meta.main) {
  const root = join(process.cwd(), ".private", "index");
  const directory = await syncDirectory(root);
  const { candidates, retired } = directoryChanges(directory);
  console.log(`Career-Ops employer registry ${directory.commit} (CC BY 4.0)`, {
    candidates: candidates.length,
    retired: retired.length,
  });
  const query = process.argv[2]?.toLowerCase();
  for (const entry of candidates
    .filter((row) =>
      query
        ? `${row.key} ${row.name}`.toLowerCase().includes(query)
        : row.india,
    )
    .slice(0, 100))
    console.log(entry.key, entry.name, entry.url);
}
