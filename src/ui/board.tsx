"use client";

import { useDeferredValue, useState } from "react";
import {
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock3,
  Columns2,
  Ellipsis,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FilePenLine,
  FileText,
  History,
  Inbox,
  MapPin,
  Plus,
  Radar,
  RefreshCw,
  ScanSearch,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { evaluate, type Fit } from "../domain/evaluation.ts";
import { companyComparables, roleReport } from "../domain/report.ts";
import { hasApplied, pending } from "../domain/application.ts";
import {
  age,
  Button,
  CheckField,
  dateLabel,
  Empty,
  EmployerContext,
  Field,
  FitLabel,
  IconButton,
  Logo,
  Modal,
  Save,
  Select,
  useApp,
  type Tab,
} from "./shared";
import { contracts, modeOptions, type Job } from "../domain/workspace.ts";

const emptyFilters = {
  location: "Location",
  mode: "Work mode",
  type: "Job type",
  score: "Match score",
  hidden: false,
  recent: false,
  pay: false,
};
const options = [
  "Match score",
  "90% and above",
  "80% and above",
  "70% and above",
];
const tabs: Tab[] = ["Overview", "Match report", "Application kit", "Activity"];
export type Ranked = { job: Job; fit: Fit };

export function Board() {
  const {
    data: { workspace },
    view,
    query,
    setQuery,
    navigate,
    jobId,
    open,
    dialog,
    close,
    busy,
  } = useApp();
  const deferred = useDeferredValue(query.trim().toLowerCase());
  const [filters, setFilters] = useState(emptyFilters);
  const [sort, setSort] = useState("Best match");
  const saved = view === "saved";
  const manualView = view !== "matches" && !saved;
  const filter = (change: Partial<typeof emptyFilters>) => {
    setFilters({ ...filters, ...change });
    if (jobId) navigate(view);
  };
  const reset = () => {
    setFilters(emptyFilters);
    setQuery("");
    navigate(view);
  };
  const filtered = Object.entries(emptyFilters).some(
    ([key, value]) => filters[key as keyof typeof filters] !== value,
  );
  const pool = workspace.jobs.filter((job) => {
    if (filters.hidden) return job.stage === "Hidden";
    if (job.stage === "Hidden") return false;
    if (saved) return job.saved;
    if (manualView) return job.kits.length || hasApplied(job);
    return !hasApplied(job);
  });
  const locations = [
    ...new Set(pool.map((job) => job.location.split(",")[0]).filter(Boolean)),
  ].sort();
  const ranked = pool
    .filter((job) => {
      if (
        deferred &&
        !`${job.title} ${job.company} ${job.description} ${job.location}`
          .toLowerCase()
          .includes(deferred)
      )
        return false;
      if (
        filters.location !== "Location" &&
        job.location.split(",")[0] !== filters.location
      )
        return false;
      if (filters.mode !== "Work mode" && job.mode !== filters.mode)
        return false;
      if (filters.type !== "Job type" && job.type !== filters.type)
        return false;
      if (filters.pay && !job.salary) return false;
      if (
        filters.recent &&
        Date.now() - Date.parse(job.published || job.added) > 86400000
      )
        return false;
      return true;
    })
    .map((job) => ({
      job,
      fit: evaluate(job, workspace.profile, workspace.preferences),
    }))
    .filter((row) => row.fit.score >= (parseInt(filters.score, 10) || 0));
  ranked.sort((left, right) => {
    if (sort === "Newest")
      return (right.job.published || right.job.added).localeCompare(
        left.job.published || left.job.added,
      );
    if (sort === "Deadline")
      return (left.job.deadline || "9999").localeCompare(
        right.job.deadline || "9999",
      );
    if (sort === "Company")
      return left.job.company.localeCompare(right.job.company);
    return right.fit.score - left.fit.score;
  });
  const current = ranked.find((item) => item.job.id === jobId) ?? ranked[0];
  const title = filters.hidden
    ? "Hidden jobs"
    : saved
      ? "Saved jobs"
      : manualView
        ? "Application details"
        : "Job matches";
  const prefs = workspace.preferences;
  const scope = [
    prefs.places || "All locations",
    prefs.remoteIndia ? "India-eligible remote" : "",
    prefs.types.join(" & ") || "All roles",
  ].filter(Boolean);
  return (
    <section className={`board ${jobId && current ? "has-selection" : ""}`}>
      <div className="board-head">
        <div className="page-title">
          <div>
            <h1>
              {title} <span className="title-count">{ranked.length}</span>
            </h1>
            <button
              className="scope"
              onClick={() => open("preferences")}
              title="Edit search preferences"
            >
              {scope.map((part) => (
                <span key={part}>{part}</span>
              ))}
              <FilePenLine size={13} />
            </button>
          </div>
          <div className="actions">
            {manualView ? (
              <Button icon={ArrowLeft} onClick={() => navigate(view)}>
                Back to {view}
              </Button>
            ) : (
              <>
                <Button icon={Plus} onClick={() => open("add")}>
                  Add job
                </Button>
                <Button
                  primary
                  icon={Radar}
                  loading={busy === "scan"}
                  disabled={!!busy}
                  onClick={() => open("scan")}
                >
                  Scan jobs
                </Button>
              </>
            )}
          </div>
        </div>
        <div className="filters">
          <div className="filter-options">
            <Select
              label="Location"
              value={filters.location}
              options={["Location", ...locations]}
              onChange={(location) => filter({ location })}
            />
            <Select
              label="Work mode"
              value={filters.mode}
              options={["Work mode", ...modeOptions]}
              onChange={(mode) => filter({ mode })}
            />
            <Select
              label="Job type"
              value={filters.type}
              options={["Job type", ...contracts]}
              onChange={(type) => filter({ type })}
            />
            <Select
              label="Minimum match"
              value={filters.score}
              options={options}
              onChange={(score) => filter({ score })}
            />
            <button
              className={`filter-more${filtered ? " active" : ""}`}
              onClick={() => open("filters")}
            >
              <SlidersHorizontal size={15} />
              Filters
            </button>
            {(filtered || query) && (
              <IconButton icon={X} label="Clear filters" onClick={reset} />
            )}
          </div>
          <div className="sort">
            <ArrowDownWideNarrow size={15} />
            <Select
              label="Sort roles"
              value={sort}
              options={["Best match", "Newest", "Deadline", "Company"]}
              onChange={setSort}
            />
          </div>
        </div>
      </div>
      {current ? (
        <div className="split-board">
          <div className="results" aria-label="Job results">
            {ranked.map(({ job, fit }) => (
              <article
                key={job.id}
                className={`job-row${job.id === current.job.id ? " selected" : ""}`}
              >
                <button
                  className="job-select"
                  aria-pressed={job.id === current.job.id}
                  onClick={() => navigate(view, job.id)}
                >
                  <Logo company={job.company} />
                  <span className="result-copy">
                    <strong>{job.title}</strong>
                    <span className="employer">
                      {job.company}
                      {workspace.sample && <small> · {job.source}</small>}
                    </span>
                  </span>
                  <span className="result-meta">
                    <MapPin size={14} />
                    {job.location || "Unspecified"}
                    {job.mode !== "Unspecified" &&
                      job.location.split(",")[0] !== job.mode && (
                        <>
                          <i />
                          {job.mode}
                        </>
                      )}
                  </span>
                  <span className="result-bottom">
                    <FitLabel score={fit.score} />
                    <span className="job-kind">
                      {job.stage === "New" ? job.type : job.stage}
                    </span>
                    <span className="age">
                      {age(job.published || job.added)}
                    </span>
                  </span>
                </button>
                <Save job={job} />
              </article>
            ))}
          </div>
          <JobDetail key={current.job.id} {...current} />
        </div>
      ) : (
        <Empty
          icon={saved ? Bookmark : ScanSearch}
          title={saved ? "No saved roles here" : "No matches here yet"}
        >
          {query || filtered ? (
            <Button icon={RefreshCw} onClick={reset}>
              Clear filters
            </Button>
          ) : saved ? (
            <Button onClick={() => navigate("matches")}>Browse matches</Button>
          ) : (
            <div className="actions">
              {!workspace.profile.confirmed && (
                <Button onClick={() => open("profile")}>Import resume</Button>
              )}
              <Button icon={Plus} onClick={() => open("add")}>
                Add job
              </Button>
              <Button icon={Radar} primary onClick={() => open("scan")}>
                Scan jobs
              </Button>
            </div>
          )}
        </Empty>
      )}
      {dialog?.kind === "filters" && (
        <Modal title="Filter jobs">
          <div className="stack">
            <Field label="Location">
              <Select
                label="Choose location"
                value={filters.location}
                options={["Location", ...locations]}
                onChange={(location) => setFilters({ ...filters, location })}
              />
            </Field>
            <div className="form-grid">
              <Field label="Work mode">
                <Select
                  label="Choose work mode"
                  value={filters.mode}
                  options={["Work mode", ...modeOptions]}
                  onChange={(mode) => setFilters({ ...filters, mode })}
                />
              </Field>
              <Field label="Job type">
                <Select
                  label="Choose job type"
                  value={filters.type}
                  options={["Job type", ...contracts]}
                  onChange={(type) => setFilters({ ...filters, type })}
                />
              </Field>
            </div>
            <Field label="Match score">
              <Select
                label="Choose minimum fit"
                value={filters.score}
                options={options}
                onChange={(score) => setFilters({ ...filters, score })}
              />
            </Field>
            <CheckField
              label="Last 24 hours"
              checked={filters.recent}
              onChange={(recent) => setFilters({ ...filters, recent })}
            />
            <CheckField
              label="Salary disclosed"
              checked={filters.pay}
              onChange={(pay) => setFilters({ ...filters, pay })}
            />
            <CheckField
              label="Hidden jobs only"
              checked={filters.hidden}
              onChange={(hidden) => setFilters({ ...filters, hidden })}
            />
            <div className="actions end">
              <Button onClick={reset}>Reset</Button>
              <Button
                primary
                onClick={() => {
                  close();
                  navigate(view);
                }}
              >
                Show {ranked.length} jobs
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

export function ScanDialog() {
  const {
    data: { workspace },
    open,
    busy,
    run,
    navigate,
    setQuery,
  } = useApp();
  const prefs = workspace.preferences;
  const live = workspace.jobs.filter(
    (job) => job.board && !hasApplied(job) && job.stage !== "Hidden",
  );
  const latest = live.sort((left, right) =>
    right.added.localeCompare(left.added),
  )[0];
  return (
    <Modal title="Search employer boards">
      <div className="stack">
        <div>
          <h3>{prefs.roles || "All job titles"}</h3>
          <p className="muted">
            {prefs.places || "All locations"} /{" "}
            {prefs.types.join(" & ") || "All roles"}
          </p>
        </div>
        <div className="tag-set">
          {prefs.boards.map((board) => (
            <span className="tag" key={`${board.provider}.${board.slug}`}>
              {board.slug} / {board.provider}
            </span>
          ))}
        </div>
        {!prefs.boards.length && (
          <p className="warning">
            No employer boards selected. Use an enabled board or paste a
            posting.
          </p>
        )}
        {workspace.lastScan && (
          <div className="stack compact">
            <h3>Last scan: {age(workspace.lastScan)}</h3>
            {workspace.reports.map((message, index) => (
              <p key={index}>{message}</p>
            ))}
          </div>
        )}
        {workspace.sample && (
          <p className="muted">
            This search uses a fictional profile. Live results are labeled by
            source.
          </p>
        )}
        <div className="actions end">
          <Button
            icon={SlidersHorizontal}
            disabled={!!busy}
            onClick={() => open("preferences")}
          >
            Preferences
          </Button>
          <Button
            icon={Radar}
            primary
            loading={busy === "scan"}
            disabled={!prefs.boards.length}
            onClick={() => void run({ action: "scan" }, "Scan complete")}
          >
            {busy === "scan" ? "Searching" : "Run search"}
          </Button>
        </div>
        {latest && (
          <Button
            disabled={!!busy}
            onClick={() => {
              setQuery("");
              navigate("matches", latest.id);
            }}
          >
            View latest result
          </Button>
        )}
      </div>
    </Modal>
  );
}

function JobDetail({ job, fit }: Ranked) {
  const {
    view,
    tab,
    open,
    navigate,
    busy,
    run,
    data: { workspace },
  } = useApp();
  const [menu, setMenu] = useState(false);
  const setTab = (next: Tab) => navigate(view, job.id, next);
  const kit = job.kits[0];
  const applied = hasApplied(job);
  return (
    <article className="job-detail" aria-label={`${job.company} job details`}>
      <div className="job-intro">
        <button className="mobile-back link" onClick={() => navigate(view)}>
          <ArrowLeft size={16} />
          All jobs
        </button>
        <div className="row between">
          <div className="row">
            <Logo company={job.company} large />
            <div className="identity">
              <strong>{job.company}</strong>
              <span>
                {job.source === "Sample" ? "Sample posting" : job.source} <i />{" "}
                {age(job.published || job.added)}
              </span>
            </div>
          </div>
          <div className="actions compact">
            <Save job={job} />
            <IconButton
              icon={Columns2}
              label="Compare jobs"
              onClick={() => open("compare", job.id)}
            />
            <div
              className="menu-shell"
              onKeyDown={(event) => {
                if (event.key === "Escape") setMenu(false);
              }}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget))
                  setMenu(false);
              }}
            >
              <IconButton
                icon={Ellipsis}
                label="More job actions"
                onClick={() => setMenu(!menu)}
              />
              {menu && (
                <div className="menu" onClick={() => setMenu(false)}>
                  <button onClick={() => open("update", job.id)}>
                    <History />
                    Check for changes
                  </button>
                  <button onClick={() => open("outreach", job.id)}>
                    <FileText />
                    Outreach drafts
                  </button>
                  {!applied && !pending(job) && (
                    <button
                      onClick={async () => {
                        if (await run({ action: "hide", id: job.id }))
                          navigate(view);
                      }}
                    >
                      {job.stage === "Hidden" ? <Eye /> : <EyeOff />}
                      {job.stage === "Hidden" ? "Restore job" : "Hide job"}
                    </button>
                  )}
                  <button onClick={() => open("delete", job.id)}>
                    <Trash2 />
                    Delete record
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        <h2>{job.title}</h2>
        <div className="facts">
          <span>
            <MapPin />
            {job.location || "Not specified"}
          </span>
          {job.mode !== "Unspecified" && (
            <span>
              <Building2 />
              {job.mode}
            </span>
          )}
          {job.type !== "Unspecified" && (
            <span>
              <BriefcaseBusiness />
              {job.type}
            </span>
          )}
        </div>
        <div className="facts">
          {job.salary && (
            <span className="salary">
              {job.salary.replace(/INR\s*/g, "\u20b9")}
            </span>
          )}
          {job.deadline && (
            <span>
              <CalendarDays />
              Closes {dateLabel(job.deadline)}
            </span>
          )}
        </div>
      </div>
      <div className="tabs" aria-label="Job sections">
        {tabs.map((label) => (
          <button
            key={label}
            aria-pressed={label === tab}
            onClick={() => setTab(label)}
          >
            {label}
            {label === "Application kit" && kit && <i />}
          </button>
        ))}
      </div>
      <div className="job-scroll" key={tab}>
        {tab === "Overview" && (
          <>
            {workspace.profile.confirmed ? (
              <button
                className="match-strip"
                onClick={() => setTab("Match report")}
              >
                <span
                  className="match-ring"
                  style={{
                    background: `conic-gradient(var(--green) ${fit.score}%, #cfe7dc 0)`,
                  }}
                >
                  <strong>{fit.score}%</strong>
                </span>
                <span>
                  <strong>
                    {fit.conflicts.length
                      ? "Review required"
                      : fit.score >= 85
                        ? "Strong match"
                        : fit.score >= 70
                          ? "Good match"
                          : "Partial match"}
                  </strong>
                  <small>
                    {fit.requirements.length
                      ? `${fit.matched.length} of ${fit.requirements.length} skills match your resume`
                      : "No recognized skills in the listing"}
                  </small>
                </span>
                <ChevronRight size={18} />
              </button>
            ) : (
              <Button icon={FilePenLine} onClick={() => open("profile")}>
                Add your resume for matching
              </Button>
            )}
            <Alerts fit={fit} />
            <Description text={job.description} />
          </>
        )}
        {tab === "Match report" && <MatchReport fit={fit} job={job} />}
        {tab === "Application kit" &&
          (kit ? (
            <div className="stack">
              <div className="row between">
                <h3>Version {job.kits.length}</h3>
                <span className="tag">{job.stage}</span>
              </div>
              <p>
                {kit.engine} · {dateLabel(kit.created)}
              </p>
              {kit.feedback.map((note, index) => (
                <p key={index}>{note}</p>
              ))}
              {Object.entries(kit.audit).map(([kind, report]) => (
                <button
                  className="task-row"
                  key={kind}
                  onClick={() => open("kit", job.id)}
                >
                  <FileCheck2 />
                  <strong>{kind}</strong>
                  <span>
                    {report.pages} {report.pages === 1 ? "page" : "pages"}
                  </span>
                  <ChevronRight size={16} />
                </button>
              ))}
              <Button icon={RefreshCw} onClick={() => open("review", job.id)}>
                Redraft
              </Button>
            </div>
          ) : (
            <Empty icon={FileText} title="No documents yet">
              <p>Resume, CV, cover letter and application answers</p>
            </Empty>
          ))}
        {tab === "Activity" && (
          <div className="stack">
            <h3>Timeline</h3>
            {job.events.map((event, index) => (
              <div key={index} className="event">
                <Clock3 size={16} />
                <div>
                  <strong>
                    {event.stage} · {dateLabel(event.at)}
                  </strong>
                  <p>{event.text}</p>
                </div>
              </div>
            ))}
            <div className="event">
              <Inbox size={16} />
              <span>Discovered {dateLabel(job.added)}</span>
            </div>
            <Button icon={Plus} onClick={() => open("tracker", job.id)}>
              Add update
            </Button>
          </div>
        )}
      </div>
      <div className="bottom-actions">
        {job.url ? (
          <a
            className="btn"
            target="_blank"
            rel="noopener noreferrer"
            href={job.url}
          >
            <ExternalLink size={16} />
            View posting
          </a>
        ) : (
          <Button
            icon={applied ? History : BriefcaseBusiness}
            onClick={() => open("tracker", job.id)}
          >
            {applied ? "Update stage" : "Track job"}
          </Button>
        )}
        <Button
          primary
          icon={kit ? FileText : Sparkles}
          disabled={!!busy}
          onClick={() => open(kit ? "kit" : "review", job.id)}
        >
          {kit ? "Review application" : "Tailor application"}
        </Button>
      </div>
    </article>
  );
}

function Alerts({ fit }: { fit: Fit }) {
  const notices = [...fit.flags, ...fit.conflicts, ...fit.checks];
  return notices.length ? (
    <div className="warning row">
      <CircleAlert size={16} />
      {notices.join(" / ")}
    </div>
  ) : null;
}
function Description({ text }: { text: string }) {
  return (
    <div className="job-copy">
      <h3>About the role</h3>
      {text.split(/\n\s*\n/).map((part, index) => {
        const [first, ...items] = part.split("\n");
        return items.length && first.length < 80 && !/[.!?]$/.test(first) ? (
          <section key={index}>
            <h3>{first}</h3>
            <ul>
              {items.map((item, position) => (
                <li key={position}>{item.replace(/^[-*]\s*/, "")}</li>
              ))}
            </ul>
          </section>
        ) : (
          <p key={index}>{part}</p>
        );
      })}
    </div>
  );
}
function MatchReport({ fit, job }: Ranked) {
  const { open, data, busy, run } = useApp();
  const { workspace } = data;
  const { profile } = workspace;
  const { criteria, goals, adjacent } = roleReport(job, profile);
  const comparisons = companyComparables(workspace, job);
  const report =
    job.analysis?.description === job.description &&
    job.analysis.profileVersion === workspace.profileVersion
      ? job.analysis
      : undefined;
  return (
    <div className="stack">
      <div className="row between">
        <h3>Resume fit</h3>
        <FitLabel score={fit.score} />
      </div>
      <Alerts fit={fit} />
      <EmployerContext job={job} />
      <p className="muted">
        {fit.coverage}% weighted skill coverage.{" "}
        {fit.titleMatch
          ? "Target role matched."
          : "Outside your target titles."}{" "}
        Fit includes preferences and is not an ATS prediction.
      </p>
      {data.ai && (
        <details>
          <summary>AI role analysis</summary>
          <p>
            One AI call shares selected resume text, goals and the job
            description with OpenAI.
          </p>
          <Button
            loading={busy === "analyze"}
            disabled={
              !!busy ||
              data.used >= data.limit ||
              !profile.confirmed ||
              !!fit.flags.length
            }
            icon={Sparkles}
            onClick={() =>
              void run({ action: "analyze", id: job.id, confirm: true })
            }
          >
            {report ? "Update AI assessment" : "Generate AI assessment"}
          </Button>
        </details>
      )}
      {report && (
        <section className="stack compact">
          <h3>AI assessment · {dateLabel(report.created)}</h3>
          <p>{report.summary}</p>
          {report.requirements.map((term, index) => (
            <div className="note" key={index}>
              <strong>{term.quote}</strong>
              <p>{term.assessment}</p>
              <small>{term.evidence || "No confirmed evidence"}</small>
            </div>
          ))}
          <p>{report.strategy}</p>
          <p>{report.questions.join("\n")}</p>
          <p>{report.redFlags.join("\n")}</p>
        </section>
      )}
      <h3>Confirmed skills ({fit.matched.length})</h3>
      {fit.matched.map((term) => (
        <div className="proof" key={term.skill}>
          <CircleCheck size={17} />
          <div>
            <strong>
              {term.skill}
              {term.exact ? "" : " · synonym"}
            </strong>
            <p>{term.evidence}</p>
            <small>Job: {term.sentence}</small>
          </div>
        </div>
      ))}
      <h3>Missing evidence ({fit.gaps.length})</h3>
      {fit.gaps.map((term) => (
        <div className="proof gap" key={term.skill}>
          <CircleAlert size={17} />
          <div>
            <strong>
              {term.skill}
              {term.optional ? " · preferred" : ""}
            </strong>
            <p>{term.sentence}</p>
          </div>
        </div>
      ))}
      {!!criteria.length && <h3>Role requirements</h3>}
      {criteria.map(({ name, excerpts }) => (
        <div key={name} className="stack compact">
          <strong>{name}</strong>
          <p>{excerpts.join("\n")}</p>
          {name === "Eligibility" && (
            <small>
              Declared work rights: {profile.authorization || "Not confirmed"}
            </small>
          )}
          {name === "Availability" && (
            <small>Available: {profile.availability || "Not confirmed"}</small>
          )}
        </div>
      ))}
      {!!goals.length && (
        <>
          <h3>Career goals</h3>
          {goals.map(({ goal, cited }, index) => (
            <div key={index}>
              <strong>{goal}</strong>
              <p>{cited || "Not explicitly mentioned"}</p>
            </div>
          ))}
        </>
      )}
      {!!comparisons.length && (
        <>
          <h3>Other roles at {job.company}</h3>
          {comparisons.map((other) => (
            <p key={other.id}>
              {other.title} · {other.salary || "Salary unknown"}
            </p>
          ))}
        </>
      )}
      {!!adjacent.length && (
        <>
          <h3>Related titles to explore</h3>
          {adjacent.map(({ title, matches }) => (
            <div key={title}>
              <strong>{title}</strong>
              <p className="muted">{matches.join(", ")}</p>
            </div>
          ))}
          <button className="link" onClick={() => open("preferences")}>
            Edit target titles
          </button>
        </>
      )}
      <Button icon={ArrowUpRight} onClick={() => open("profile")}>
        Review profile
      </Button>
    </div>
  );
}
