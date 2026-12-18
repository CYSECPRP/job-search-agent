import { randomUUID, createHash } from "node:crypto";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import { join, isAbsolute } from "node:path";
import { z } from "zod";
import { actions } from "../domain/commands.ts";
import { earlyCareer } from "../domain/eligibility.ts";
import { evaluate } from "../domain/evaluation.ts";
import {
  iso,
  Problem,
  type Posting,
  type Workspace,
} from "../domain/workspace.ts";
import { pipelineRows, reviewMail } from "../domain/inbox.ts";

const permitted =
  /^(?:pipeline\.md|(?:seen_jobs|results|jobs)\.json|(?:jobs|results)\.(?:tsv|csv|ndjson)|linkedin-[a-z0-9_-]+\.(?:eml|txt|mbox))$/i;
export const companionEnabled = (owner: string) =>
  !!process.env.JOB_AGENT_INTAKE_ROOT &&
  isAbsolute(process.env.JOB_AGENT_INTAKE_ROOT) &&
  z.uuid().safeParse(owner).success;

export async function parseExport(
  workspace: Workspace,
  name: string,
  text: string,
): Promise<Posting[]> {
  if (
    !permitted.test(name) ||
    !workspace.preferences.readExports ||
    text.length > 2000000
  )
    return [];
  const mail = name.toLowerCase().startsWith("linkedin-");
  const rows = mail
    ? (await reviewMail(workspace, [text])).leads
    : pipelineRows(text);
  const postings: Posting[] = [];
  for (const row of rows) {
    if (
      !actions.safeParse({ action: "leads", leads: [row], confirm: true })
        .success
    )
      continue;
    const fit = evaluate(row, workspace.profile, workspace.preferences);
    if (
      fit.conflicts.length ||
      (!mail &&
        (workspace.preferences.earlyTech
          ? !earlyCareer(row)
          : !fit.titleMatch)) ||
      (row.description && fit.score < workspace.preferences.minimumFit)
    )
      continue;
    postings.push({
      ...row,
      added: iso(),
      id: randomUUID(),
      published: "",
      questions: [],
      incomplete: !row.description,
    });
  }
  return postings;
}

export async function readExports(owner: string, workspace: Workspace) {
  if (!workspace.preferences.readExports || !companionEnabled(owner))
    throw new Problem("No personal import folder configured.");
  const root = await realpath(process.env.JOB_AGENT_INTAKE_ROOT!);
  const directory = join(root, owner);
  if (
    (await realpath(directory)) !== directory ||
    !(await lstat(directory)).isDirectory()
  )
    throw new Problem("Personal import folder unavailable.");
  const files = (await readdir(directory, { withFileTypes: true }))
    .filter((item) => item.isFile() && permitted.test(item.name))
    .sort((left, right) => left.name.localeCompare(right.name));
  const completed: Record<string, string> = {};
  const results: Posting[] = [];
  let read = 0;
  let skipped = 0;
  for (const item of files.slice(0, 300)) {
    const path = join(directory, item.name);
    const identity = createHash("sha256").update(item.name).digest("hex");
    const meta = await lstat(path);
    const version = `${meta.size}:${meta.mtimeMs}`;
    if (workspace.exportFiles?.[identity] === version) {
      completed[identity] = version;
      continue;
    }
    if (Date.now() - meta.mtimeMs < 5000) continue;
    if (
      !meta.isFile() ||
      meta.nlink !== 1 ||
      meta.size > 2000000 ||
      (await realpath(path)) !== path
    ) {
      skipped++;
      continue;
    }
    if (read >= 6) {
      skipped++;
      continue;
    }
    const file = await open(path, "r");
    try {
      const actual = await file.stat();
      if (
        actual.ino !== meta.ino ||
        actual.dev !== meta.dev ||
        actual.size !== meta.size ||
        actual.mtimeMs !== meta.mtimeMs
      ) {
        skipped++;
        continue;
      }
      const bytes = Buffer.alloc(actual.size);
      const { bytesRead } = await file.read(bytes, 0, actual.size, 0);
      if (
        bytesRead !== actual.size ||
        (await file.stat()).mtimeMs !== meta.mtimeMs
      ) {
        skipped++;
        continue;
      }
      read++;
      results.push(
        ...(await parseExport(workspace, item.name, bytes.toString("utf8"))),
      );
      completed[identity] = version;
    } catch {
      skipped++;
    } finally {
      await file.close();
    }
  }
  return {
    postings: results,
    completed,
    read,
    skipped: skipped + Math.max(files.length - 300, 0),
  };
}
