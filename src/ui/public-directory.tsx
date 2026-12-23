import { useState } from "react";
import { ArrowUpRight, ChevronRight, RefreshCw, Search } from "lucide-react";
import { employers, type PublicFeed } from "../domain/public-jobs.ts";
import { publicSources, sourceKey } from "../domain/public-sources.ts";
import { LocalDialog } from "./public-tools";
import { age, Button, Logo } from "./shared";

const directory = [
  ...employers.map(({ slug, name }) => ({
    key: slug as string,
    name: name as string,
    provider: "Greenhouse",
  })),
  ...publicSources.map((board) => ({
    key: sourceKey(board),
    name: board.name,
    provider: board.provider,
  })),
];
export type Connection = "Connecting" | "Index online" | "Snapshot" | "Offline";

export function coverage(
  feeds: PublicFeed[],
  live: PublicFeed[],
  connection: Connection,
) {
  const bySource = new Map(feeds.map((feed) => [feed.slug, feed]));
  const active = new Set(live.map((feed) => feed.slug));
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const boards = new Map(directory.map((board) => [board.key, board]));
  for (const { slug, registration } of feeds) {
    if (registration && !boards.has(slug))
      boards.set(slug, {
        key: slug,
        name: registration.name,
        provider: registration.provider,
      });
  }
  const rows = [...boards.values()]
    .map((board) => {
      const feed = bySource.get(board.key);
      const checked = feed?.checked;
      const status =
        feed?.status === "unavailable"
          ? "Unavailable"
          : !checked
            ? "Pending"
            : !active.has(board.key)
              ? "Snapshot"
              : feed.next && now > Date.parse(feed.next) + 120000
                ? "Delayed"
                : feed.status === "partial"
                  ? "Partial"
                  : "Checked";
      const count =
        feed?.jobs.filter(
          (job) =>
            job.india &&
            job.family &&
            !job.unconfirmed &&
            (!job.deadline || job.deadline >= today),
        ).length ?? 0;
      return {
        ...board,
        checked,
        status,
        count,
        next: feed?.next,
        completed: feed?.completed,
      };
    })
    .sort(
      (left, right) =>
        right.count - left.count || left.name.localeCompare(right.name),
    );
  const checked = rows.filter((row) => row.status === "Checked").length;
  const partial = rows.filter((row) => row.status === "Partial").length;
  const hiring = new Set(
    rows
      .filter(
        (row) =>
          row.count && ["Checked", "Partial", "Snapshot"].includes(row.status),
      )
      .map((row) => row.name),
  ).size;
  const companies = [...new Set(rows.map((board) => board.name))].sort();
  return { connection, rows, checked, partial, hiring, companies };
}

export function JobSources({
  summary,
  close,
  choose,
  refresh,
  pending,
}: {
  summary: ReturnType<typeof coverage>;
  close: () => void;
  choose: (company: string) => void;
  refresh: () => void;
  pending: boolean;
}) {
  const [query, search] = useState("");
  const [filter, select] = useState("All sources");
  const { rows, checked, partial, hiring, connection } = summary;
  const filtered = rows.filter(
    (row) =>
      `${row.name} ${row.provider}`
        .toLowerCase()
        .includes(query.toLowerCase().trim()) &&
      (filter === "All sources" ||
        (filter === "With jobs" ? row.count > 0 : filter === row.status)),
  );
  return (
    <LocalDialog wide title="Job sources" close={close}>
      <div className="directory-metrics">
        <span>
          <strong>{hiring}</strong>Hiring in India
        </span>
        <span>
          <strong>{checked}</strong>Checked
        </span>
        <span>
          <strong>{partial}</strong>Partial
        </span>
        <span>
          <strong>{rows.length - checked - partial}</strong>Other sources
        </span>
      </div>
      <div className="directory-search">
        <label>
          <Search size={16} />
          <input
            type="search"
            aria-label="Search employers"
            placeholder="Company or hiring platform"
            className="text-input"
            value={query}
            onChange={(event) => search(event.target.value)}
          />
        </label>
        <select
          className="text-input"
          aria-label="Source status"
          value={filter}
          onChange={(event) => select(event.target.value)}
        >
          {[
            "All sources",
            "With jobs",
            "Checked",
            "Partial",
            "Delayed",
            "Unavailable",
            "Pending",
            "Snapshot",
          ].map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </div>
      <small>
        {connection} / {filtered.length} of {rows.length} sources
      </small>
      <div className="directory-rows">
        {filtered.map((row) => (
          <button
            key={row.key}
            type="button"
            className="directory-row"
            disabled={!row.count}
            onClick={() => choose(row.name)}
          >
            <Logo company={row.name} />
            <span>
              <strong>{row.name}</strong>
              <small>
                {row.provider} /{" "}
                {row.checked
                  ? `Checked ${age(row.checked)}`
                  : "No successful check"}
              </small>
              {row.status === "Partial" && (
                <small>
                  {row.completed
                    ? `Last complete scan ${age(row.completed)}`
                    : "Incomplete scan"}
                </small>
              )}
              {row.status === "Unavailable" && row.next && (
                <small>
                  Retry after {new Date(row.next).toLocaleString("en-IN")}
                </small>
              )}
            </span>
            <span
              className={`tag ${row.status === "Checked" ? "yes" : "attention"}`}
            >
              {row.status}
            </span>
            <span className="directory-count">
              {row.count} {row.count === 1 ? "job" : "jobs"}
            </span>
            {row.count > 0 && <ChevronRight size={16} />}
          </button>
        ))}
        {!filtered.length && <p role="status">No matching employers</p>}
      </div>
      <div className="row between wrap">
        <Button icon={RefreshCw} disabled={pending} onClick={refresh}>
          Refresh sources
        </Button>
        <a
          className="link"
          href="https://github.com/CYSECPRP/job-search-agent/issues/new?title=Suggest%20an%20employer&body=Company%3A%20%0AOfficial%20public%20careers%20URL%3A%20"
          target="_blank"
          rel="noopener noreferrer"
        >
          Suggest a company on GitHub <ArrowUpRight size={15} />
        </a>
      </div>
      <small>
        Directory adapted from the{" "}
        <a
          href="https://github.com/career-ops-hq/career-ops/tree/main/employers"
          target="_blank"
          rel="noopener noreferrer"
        >
          Career-Ops registry
        </a>{" "}
        by Santiago Fern&aacute;ndez de Valderrama and contributors,{" "}
        <a
          href="https://creativecommons.org/licenses/by/4.0/"
          target="_blank"
          rel="noopener noreferrer"
        >
          CC BY 4.0
        </a>
        .
      </small>
    </LocalDialog>
  );
}
