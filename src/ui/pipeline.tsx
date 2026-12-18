import { useState } from "react";
import { stringify } from "csv-stringify/browser/esm/sync";
import {
  ArrowRight,
  CalendarDays,
  ChartNoAxesCombined,
  CheckCheck,
  ChevronRight,
  Columns3,
  Download,
  FileStack,
  Inbox,
  List,
  Plus,
  Radar,
  Upload,
} from "lucide-react";
import { hasApplied, pending } from "../domain/application.ts";
import { evaluate } from "../domain/evaluation.ts";
import {
  day,
  followUp,
  iso,
  outcomes,
  stages,
  type Job,
  type Stage,
  type Workspace,
} from "../domain/workspace.ts";
import {
  Button,
  dateLabel,
  Empty,
  FitLabel,
  IconButton,
  Logo,
  saveBlob,
  Select,
  useApp,
} from "./shared";
import { JobActions } from "./follow";

const tracked = (job: Job) => !["New", "Saved", "Hidden"].includes(job.stage);
const appliedOn = (job: Job) =>
  job.events.find(
    (event) => event.stage === "Applied" && event.type === "stage",
  )?.at || "";
const reached = (job: Job, stage: Stage) =>
  job.events.some((event) => event.type === "stage" && event.stage === stage);

export function csv(workspace: Workspace) {
  const rows = workspace.jobs.filter(tracked).map((job) => ({
    date: (appliedOn(job) || job.added).slice(0, 10),
    company: job.company,
    role: job.title,
    status: job.stage,
    location: job.location,
    salary: job.salary,
    source: job.url,
    deadline: job.deadline,
    notes: job.events
      .map((event) => `${event.at.slice(0, 10)} ${event.text}`)
      .join("\n"),
  }));
  saveBlob(
    "rolelane-applications.csv",
    stringify(rows, {
      header: true,
      columns: [
        "date",
        "company",
        "role",
        "status",
        "location",
        "salary",
        "source",
        "deadline",
        "notes",
      ],
      escape_formulas: true,
    }),
    "text/csv;charset=utf-8",
  );
}

function offline(workspace: Workspace) {
  const report = document.implementation.createHTMLDocument(
    "Rolelane application report",
  );
  const header = report.createElement("h1");
  header.textContent = `Application report | ${dateLabel(iso())}`;
  report.body.append(header);
  const style = report.createElement("style");
  style.textContent =
    "body{font:15px sans-serif;margin:40px;color:#17362b}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ccd9ce;padding:12px;text-align:left}td{vertical-align:top}th{background:#eef6f2}";
  report.head.append(style);
  const charset = report.createElement("meta");
  charset.setAttribute("charset", "utf-8");
  report.head.prepend(charset);
  const table = report.createElement("table");
  const rows = [
    ["Employer", "Role", "Stage", "Applied", "Deadline", "Last event"],
    ...workspace.jobs
      .filter(tracked)
      .map((job) => [
        job.company,
        job.title,
        job.stage,
        appliedOn(job).slice(0, 10),
        job.deadline,
        job.events[0]?.text || "",
      ]),
  ];
  rows.forEach((values, index) => {
    const row = table.insertRow();
    for (const value of values) {
      const cell = report.createElement(index ? "td" : "th");
      cell.textContent = value;
      row.append(cell);
    }
  });
  report.body.append(table);
  saveBlob(
    "rolelane-report.html",
    "<!doctype html>" + report.documentElement.outerHTML,
    "text/html;charset=utf-8",
  );
}

function JobTitle({ job }: { job: Job }) {
  const { navigate } = useApp();
  return (
    <button
      className="row item-title"
      onClick={() =>
        navigate(
          hasApplied(job) || job.kits.length ? "tracker" : "matches",
          job.id,
        )
      }
    >
      <Logo company={job.company} />
      <span>
        <strong>{job.title}</strong>
        <small>{job.company}</small>
      </span>
    </button>
  );
}

export function Today() {
  const {
    data: { workspace },
    open,
    navigate,
  } = useApp();
  const now = Date.now();
  const tasks: { job: Job; label: string; due: string; onClick: () => void }[] =
    [];
  for (const job of workspace.jobs) {
    const follow = followUp(job, workspace.preferences.followDays);
    if (follow && follow <= now)
      tasks.push({
        job,
        label: "Follow up",
        due: iso(follow),
        onClick: () => open("outreach", job.id),
      });
    if (job.stage === "Interview")
      tasks.push({
        job,
        label: "Interview prep",
        due: job.interviewAt || "",
        onClick: () => navigate("interviews", job.id),
      });
    if (job.stage === "Assessment")
      tasks.push({
        job,
        label: "Review assessment",
        due: "",
        onClick: () => open("tracker", job.id),
      });
    if (job.stage === "Offer")
      tasks.push({
        job,
        label: "Review offer",
        due: "",
        onClick: () => navigate("interviews", job.id),
      });
    if (pending(job))
      tasks.push({
        job,
        label: "Verify send",
        due: job.submission!.at,
        onClick: () => open("tracker", job.id),
      });
    else if (["Drafted", "Ready"].includes(job.stage))
      tasks.push({
        job,
        label: job.stage === "Ready" ? "Finish application" : "Review draft",
        due: job.deadline,
        onClick: () => open("kit", job.id),
      });
    if (
      job.stage === "New" &&
      job.deadline &&
      Date.parse(job.deadline) - now < day * 4 &&
      job.deadline >= iso().slice(0, 10)
    )
      tasks.push({
        job,
        label: "Closing soon",
        due: job.deadline,
        onClick: () => navigate("matches", job.id),
      });
  }
  return (
    <section className="workspace-page stack">
      <div className="page-title">
        <div>
          <h1>Today</h1>
          <p className="muted">
            {dateLabel(iso())} · {tasks.length} next steps
          </p>
        </div>
        <Button primary icon={Radar} onClick={() => open("scan")}>
          Scan jobs
        </Button>
      </div>
      {!workspace.profile.confirmed && (
        <Button icon={Upload} onClick={() => open("profile")}>
          Set up master profile
        </Button>
      )}
      {tasks.length ? (
        <div className="data-list">
          {tasks
            .sort((left, right) =>
              (left.due || "9999").localeCompare(right.due || "9999"),
            )
            .map(({ job, label, due, onClick }) => (
              <div className="data-row" key={`${job.id}${label}`}>
                <JobTitle job={job} />
                {due && (
                  <span className="muted row">
                    <CalendarDays size={15} />
                    {dateLabel(due)}
                  </span>
                )}
                <Button icon={ArrowRight} onClick={onClick}>
                  {label}
                </Button>
              </div>
            ))}
        </div>
      ) : (
        <Empty icon={CheckCheck} title="No tasks due">
          <Button onClick={() => navigate("matches")}>View job matches</Button>
        </Empty>
      )}
      <h2>Search activity</h2>
      <p className="muted">
        {workspace.lastScan
          ? `Last scan: ${new Date(workspace.lastScan).toLocaleString()}`
          : "No completed scans"}
      </p>
      {workspace.reports.map((message, index) => (
        <p key={index}>{message}</p>
      ))}
    </section>
  );
}

export function Tracker() {
  const {
    data: { workspace },
    open,
    navigate,
  } = useApp();
  const [mode, setMode] = useState<"List" | "Board">("List");
  const [filter, setFilter] = useState("All stages");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("Recent activity");
  const jobs = workspace.jobs
    .filter(tracked)
    .filter((job) => filter === "All stages" || job.stage === filter)
    .filter((job) =>
      `${job.company} ${job.title}`
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  jobs.sort((left, right) =>
    sort === "Company"
      ? left.company.localeCompare(right.company)
      : (right.events[0]?.at || "").localeCompare(left.events[0]?.at || ""),
  );
  const group = (job: Job) =>
    outcomes.includes(job.stage)
      ? "Closed"
      : ["Drafted", "Ready"].includes(job.stage)
        ? "Preparing"
        : ["Interview", "Offer"].includes(job.stage)
          ? "Interview & offer"
          : "In progress";
  return (
    <section className="workspace-page stack">
      <div className="page-title">
        <h1>Applications</h1>
        <div className="actions">
          <Button icon={Upload} onClick={() => open("history")}>
            Import CSV
          </Button>
          <Button icon={Download} onClick={() => csv(workspace)}>
            Export CSV
          </Button>
        </div>
      </div>
      <div className="actions between">
        <div className="actions">
          <input
            type="search"
            aria-label="Filter applications"
            placeholder="Filter applications"
            className="text-input narrow"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            label="Application stage"
            value={filter}
            options={[
              "All stages",
              ...stages.filter(
                (stage) => !["Saved", "Hidden", "New"].includes(stage),
              ),
            ]}
            onChange={setFilter}
          />
          <Select
            label="Sort applications"
            value={sort}
            options={["Recent activity", "Company"]}
            onChange={setSort}
          />
        </div>
        <div className="segmented">
          <IconButton
            icon={List}
            label="List"
            active={mode === "List"}
            onClick={() => setMode("List")}
          />
          <IconButton
            icon={Columns3}
            label="Kanban board"
            active={mode === "Board"}
            onClick={() => setMode("Board")}
          />
        </div>
      </div>
      {!jobs.length ? (
        <Empty icon={Inbox} title="No applications found">
          <Button onClick={() => navigate("matches")}>View matches</Button>
        </Empty>
      ) : mode === "List" ? (
        <div className="data-list">
          {jobs.map((job) => (
            <div key={job.id} className="data-row tracker-row">
              <JobTitle job={job} />
              <div className="stage-info">
                <span
                  className={`tag ${job.stage === "Interview" || job.stage === "Offer" ? "yes" : ""}`}
                >
                  {pending(job) ? "Verify email" : job.stage}
                </span>
                <small>{dateLabel(job.events[0]?.at)}</small>
              </div>
              <JobActions job={job} />
            </div>
          ))}
        </div>
      ) : (
        <div className="kanban">
          {["Preparing", "In progress", "Interview & offer", "Closed"].map(
            (title) => {
              const members = jobs.filter((job) => group(job) === title);
              return (
                <section key={title}>
                  <h3>
                    {title} <span className="tag">{members.length}</span>
                  </h3>
                  {members.map((job) => (
                    <article key={job.id} className="kanban-item">
                      <JobTitle job={job} />
                      <div className="row between">
                        <span className="tag">{job.stage}</span>
                        <button
                          className="link"
                          onClick={() => open("tracker", job.id)}
                        >
                          Update <ChevronRight size={14} />
                        </button>
                      </div>
                    </article>
                  ))}
                </section>
              );
            },
          )}
        </div>
      )}
    </section>
  );
}

export function DocumentsPage() {
  const {
    data: { workspace },
    open,
    navigate,
  } = useApp();
  const kits = workspace.jobs
    .filter((job) => job.kits.length)
    .sort((left, right) =>
      right.kits[0].created.localeCompare(left.kits[0].created),
    );
  return (
    <section className="workspace-page stack">
      <div className="page-title">
        <h1>Documents</h1>
        <Button icon={Plus} primary onClick={() => open("add")}>
          Add job
        </Button>
      </div>
      <div className="data-list">
        <div className="data-row">
          <div className="row">
            <FileStack size={20} />
            <div>
              <strong>Master resume</strong>
              <p className="muted">
                {workspace.profile.source || "Not set up"}
              </p>
            </div>
          </div>
          <Button icon={Upload} onClick={() => open("profile")}>
            Edit profile
          </Button>
        </div>
      </div>
      <h2>Application kits</h2>
      {kits.length ? (
        <div className="data-list">
          {kits.map((job) => (
            <div className="data-row" key={job.id}>
              <JobTitle job={job} />
              <span className="muted">
                v{job.kits.length} · {dateLabel(job.kits[0].created)}
              </span>
              <Button onClick={() => open("kit", job.id)}>Open kit</Button>
            </div>
          ))}
        </div>
      ) : (
        <Empty icon={FileStack} title="No tailored kits yet">
          <Button onClick={() => navigate("matches")}>Select a job</Button>
        </Empty>
      )}
    </section>
  );
}

export function Insights() {
  const {
    data: { workspace },
    open,
  } = useApp();
  const applicants = workspace.jobs.filter(hasApplied);
  const total = applicants.length;
  const replied = applicants.filter((job) =>
    [
      "Responded",
      "Assessment",
      "Interview",
      "Offer",
      "Accepted",
      "Declined",
      "Rejected",
    ].includes(job.stage),
  );
  const interviews = applicants.filter((job) => reached(job, "Interview"));
  const offers = applicants.filter((job) => reached(job, "Offer"));
  const points = [
    ["Applications", total],
    ["Replies", replied.length],
    ["Interviews", interviews.length],
    ["Offers", offers.length],
  ] as const;
  const evaluated = applicants.map((job) => ({
    job,
    fit: evaluate(job, workspace.profile, workspace.preferences),
  }));
  return (
    <section className="workspace-page stack">
      <div className="page-title">
        <h1>Insights</h1>
        <div className="actions">
          <Button icon={Download} onClick={() => offline(workspace)}>
            Offline report
          </Button>
          {offers.length > 0 && (
            <Button onClick={() => open("compare", offers[0].id)}>
              Compare offers
            </Button>
          )}
        </div>
      </div>
      {!total ? (
        <Empty
          icon={ChartNoAxesCombined}
          title="No submitted applications to analyze"
        />
      ) : (
        <>
          <h2>Application funnel</h2>
          <div className="funnel">
            {points.map(([name, count]) => (
              <div key={name}>
                <span>{name}</span>
                <div>
                  <i style={{ width: `${(count / total) * 100}%` }} />
                </div>
                <strong>{count}</strong>
                <span>{Math.round((count / total) * 100)}%</span>
              </div>
            ))}
          </div>
          <h2>Outcomes by fit</h2>
          <p className="muted">
            Current profile estimates, not historical scores.{" "}
            {total < 20 &&
              "Too few applications to recommend changing search rules."}
          </p>
          <div className="data-list">
            {[90, 75, 0].map((floor) => {
              const section = evaluated.filter(
                ({ fit }) =>
                  fit.score >= floor &&
                  fit.score < (floor === 90 ? 101 : floor === 75 ? 90 : 75),
              );
              return (
                <div className="data-row" key={floor}>
                  <strong>
                    {floor === 90
                      ? "90-100%"
                      : floor === 75
                        ? "75-89%"
                        : "Below 75%"}
                  </strong>
                  <span>{section.length} applied</span>
                  <span>
                    {
                      section.filter((item) => interviews.includes(item.job))
                        .length
                    }{" "}
                    interviews
                  </span>
                  <span>
                    {
                      section.filter((item) => item.job.stage === "Rejected")
                        .length
                    }{" "}
                    rejections
                  </span>
                </div>
              );
            })}
          </div>
          <h2>Applications by source</h2>
          <div className="data-list">
            {[...new Set(applicants.map((job) => job.source))].map((source) => (
              <div className="data-row" key={source}>
                <strong>{source}</strong>
                <span>
                  {applicants.filter((job) => job.source === source).length}{" "}
                  submitted
                </span>
                <span>
                  {replied.filter((job) => job.source === source).length}{" "}
                  replies
                </span>
              </div>
            ))}
          </div>
          <h2>Compensation</h2>
          <div className="data-list">
            {evaluated
              .filter(({ job }) => job.salary)
              .map(({ job, fit }) => (
                <div className="data-row" key={job.id}>
                  <JobTitle job={job} />
                  <FitLabel score={fit.score} />
                  <span>{job.salary}</span>
                </div>
              ))}
          </div>
        </>
      )}
    </section>
  );
}
