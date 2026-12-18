import { marked, type Tokens } from "marked";
import { stringify } from "csv-stringify/browser/esm/sync";
import { hasApplied, pending } from "./application.ts";
import type { Job, Workspace } from "./workspace.ts";

export function markdownRows(input: string) {
  const result: Record<string, string>[] = [];
  for (const token of marked.lexer(input, { gfm: true })) {
    if (token.type !== "table") continue;
    const table = token as Tokens.Table;
    const keys = table.header.map((cell) => cell.text.trim().toLowerCase());
    if (
      !keys.includes("company") ||
      !keys.some((key) => ["role", "title"].includes(key))
    )
      continue;
    for (const cells of table.rows) {
      const record: Record<string, string> = Object.create(null);
      cells.forEach((cell, index) => {
        const key = keys[index];
        if (
          ![
            "company",
            "title",
            "role",
            "status",
            "url",
            "date",
            "notes",
            "location",
            "deadline",
            "salary",
          ].includes(key)
        )
          return;
        const link = cell.tokens.find((token) => token.type === "link");
        if (
          link?.type === "link" &&
          /^https:\/\//i.test(link.href) &&
          ["role", "title", "url"].includes(key)
        )
          record.url = link.href;
        if (key !== "url" || !record.url)
          record[key] = link?.type === "link" ? link.text : cell.text.trim();
      });
      result.push(record);
    }
  }
  return result;
}

export function markdownLeads(text: string) {
  const tables = markdownRows(text);
  const lines = text.split(/\r?\n/).flatMap((raw) => {
    const line = raw.trim();
    if (
      (line.startsWith("|") && tables.length) ||
      /^[-*] \[[xX!]\]|^#+|^[-*] \[ \] (?:~~|#--|#\d|\[\d)/.test(line) ||
      /\b(?:applied|rejected|withdrawn|hidden|skipped)\b/i.test(line)
    )
      return [];
    const url = line.match(/https:\/\/[^\s|)<>]+/i)?.[0];
    if (!url) return [];
    const cells = line
      .replace(/^[-*]\s+(?:\[ \]\s+)?/, "")
      .split(/(?<!\\)\|/)
      .map((part) => part.trim().replaceAll("\\|", "|"))
      .filter(Boolean);
    const location = cells[3] && !/^[\w-]+:/.test(cells[3]) ? cells[3] : "";
    if (cells[0] === url)
      return [
        {
          url,
          company: cells[1] ?? "",
          title: cells[2] ?? "",
          location,
          salary: cells[4] && !/^[\w-]+:/.test(cells[4]) ? cells[4] : "",
        },
      ];
    return [
      {
        url,
        company: cells[0] ?? "",
        title: cells[1] ?? "",
        location: "",
        salary: "",
      },
    ];
  });
  return [...tables, ...lines];
}

const safe = (text: string) =>
  text
    .replace(/[\r\n]+/g, " ")
    .replaceAll("|", "\\|")
    .replace(/[<>]/g, "");
const pendingJobs = (workspace: Workspace) =>
  workspace.jobs.filter(
    (job) =>
      job.source !== "Sample" &&
      job.stage !== "Hidden" &&
      job.url &&
      !job.closed &&
      !pending(job) &&
      !hasApplied(job),
  );
const submitted = (workspace: Workspace) =>
  workspace.jobs.filter((job) => job.source !== "Sample" && hasApplied(job));
const date = (job: Job) =>
  job.events
    .find((item) => item.type === "stage" && item.stage === "Applied")
    ?.at.slice(0, 10) ?? "";
export const formatsForExchange = [
  "Career-Ops pipeline",
  "Career-Ops tracker",
  "AI Job Search results",
  "AI Job Search tracker",
] as const;
export function exchange(
  workspace: Workspace,
  format: (typeof formatsForExchange)[number],
) {
  const jobs = pendingJobs(workspace);
  if (format === "Career-Ops pipeline")
    return {
      name: "pipeline.md",
      content: [
        "# Pipeline",
        "",
        "## Pending",
        "",
        ...jobs.map(
          (job) =>
            `- [ ] ${job.url} | ${safe(job.company)} | ${safe(job.title)} | ${safe(job.location)} | ${safe(job.salary)}`,
        ),
        "",
      ].join("\n"),
    };
  if (format === "Career-Ops tracker")
    return {
      name: "applications.md",
      content: [
        "# Applications Tracker",
        "",
        "| # | Date | Company | Via | Role | Score | Status | PDF | Report | Notes |",
        "|---|---|---|---|---|---|---|---|---|---|",
        ...submitted(workspace).map(
          (job, index) =>
            `| ${index + 1} | ${date(job)} | ${safe(job.company)} | ${job.source} | ${safe(job.title)} | | ${job.stage} | | | |`,
        ),
        "",
      ].join("\n"),
    };
  if (format === "AI Job Search results")
    return {
      name: "results.json",
      content: JSON.stringify(
        {
          results: jobs.map(
            ({
              company,
              title,
              location,
              url,
              deadline,
              salary,
              description,
            }) => ({
              company,
              title,
              location,
              url,
              deadline,
              salary,
              description,
            }),
          ),
        },
        null,
        2,
      ),
    };
  return {
    name: "job_search_tracker.csv",
    content: stringify(
      submitted(workspace).map((job) => ({
        date: date(job),
        company: job.company,
        role: job.title,
        role_type: job.type,
        channel: job.source,
        status:
          job.stage === "Accepted"
            ? "hired"
            : job.stage === "Declined"
              ? "offer_declined"
              : job.stage.toLowerCase().replaceAll(" ", "_"),
        source: job.url,
        deadline: job.deadline,
      })),
      {
        header: true,
        escape_formulas: true,
        columns: [
          "date",
          "company",
          "sector",
          "role",
          "role_type",
          "channel",
          "status",
          "contact_person",
          "fit_rating",
          "notes",
          "cv_file",
          "cover_letter_file",
          "source",
          "deadline",
        ],
      },
    ),
  };
}
