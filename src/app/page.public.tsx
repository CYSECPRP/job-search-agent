"use client";

import { useDeferredValue, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  BriefcaseBusiness,
  Building2,
  Check,
  CircleCheck,
  ClipboardList,
  Compass,
  Download,
  EyeOff,
  FileUser,
  Globe2,
  Inbox,
  Link2,
  ListPlus,
  MapPin,
  Moon,
  Pause,
  Plus,
  Puzzle,
  Radar,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Undo2,
  X,
} from "lucide-react";
import {
  employers,
  publicDetail,
  publicFeed,
  validOpening,
  type Opening,
  type PublicFeed,
} from "../domain/public-jobs.ts";
import {
  defaultFilters,
  rankedJobs,
  searchFilters,
  skillCoverage,
  type SearchFilters,
} from "../domain/job-agent.ts";
import { AgentSettings, useSearchAgent } from "../ui/public-agent";
import {
  LocalDialog,
  SkillPicker,
  Tracker,
  useApplications,
} from "../ui/public-tools";
import { FlightBand } from "../ui/flight";
import { OpeningBrief } from "../ui/public-brief";
import { PublicIntake } from "../ui/public-intake";
import { AssistantSetup } from "../ui/public-review";
import {
  DeskDialogs,
  useApplicationDesk,
  type ApplicationDesk,
} from "../ui/application-desk";
import {
  age,
  Brand,
  Button,
  dateLabel,
  Empty,
  IconButton,
  Logo,
  saveBlob,
} from "../ui/shared";
import "./public-board.css";

const storageKey = "rolelane:public:bookmarks";
const views = {
  Jobs: "Discover jobs",
  Review: "Review queue",
  Saved: "Saved jobs",
  Hidden: "Hidden jobs",
};
type BoardView = keyof typeof views;

function useListings() {
  const [feeds, setFeeds] = useState<PublicFeed[]>([]);
  const [live, setLive] = useState<PublicFeed[]>([]);
  const previous = useRef<PublicFeed[]>([]);
  const [cycle, setCycle] = useState(0);
  const [pending, setPending] = useState(true);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    async function update() {
      setPending(true);
      if (!previous.current.length) {
        try {
          const snapshot = await fetch("./openings.json", {
            signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
          });
          if (snapshot.ok) {
            const data: PublicFeed[] = await snapshot.json();
            if (signal.aborted) return;
            if (
              Array.isArray(data) &&
              data.every((feed) => Array.isArray(feed.jobs))
            ) {
              previous.current = data.map((feed) => ({
                ...feed,
                jobs: feed.jobs.filter(
                  (job) =>
                    validOpening(job) && job.key.startsWith(feed.slug + "-"),
                ),
              }));
              setFeeds(previous.current);
            }
          }
        } catch {
          if (signal.aborted) return;
        }
      }
      const failed: string[] = [];
      const next: PublicFeed[] = [];
      const fresh: PublicFeed[] = [];
      for (let start = 0; start < employers.length; start += 6) {
        if (signal.aborted) return;
        const batch = await Promise.all(
          employers.slice(start, start + 6).map(async (employer) => {
            const prior = previous.current.find(
              (feed) => feed.slug === employer.slug,
            );
            try {
              const result = await publicFeed(
                employer,
                AbortSignal.any([signal, AbortSignal.timeout(15000)]),
                prior,
              );
              fresh.push(result);
              return result;
            } catch {
              failed.push(employer.name);
              return prior;
            }
          }),
        );
        next.push(...batch.filter((feed) => feed !== undefined));
      }
      if (signal.aborted) return;
      previous.current = next;
      setFeeds(previous.current);
      setLive(fresh);
      setUnavailable(failed);
      setPending(false);
    }
    void update();
    return () => controller.abort();
  }, [cycle]);
  return {
    feeds,
    live,
    pending,
    unavailable,
    refresh: () => setCycle((value) => value + 1),
  };
}

function OpeningDetails({
  job,
  desk,
  bookmark,
  queueControl,
  dismiss,
  back,
  skills,
  tracker,
}: {
  job: Opening;
  desk: ApplicationDesk;
  bookmark: React.ReactNode;
  queueControl: React.ReactNode;
  dismiss: React.ReactNode;
  back: () => void;
  skills: string[];
  tracker: ReturnType<typeof useApplications>;
}) {
  const [entry, setEntry] =
    useState<Awaited<ReturnType<typeof publicDetail>>>();
  const [failed, setFailed] = useState(false);
  const [sharing, setSharing] = useState<"copied" | "manual">();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setEntry(undefined);
    setFailed(false);
    void publicDetail(
      job,
      AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
    )
      .then((result) => {
        if (!controller.signal.aborted) setEntry(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [job, retry]);
  const current = entry?.job ?? job;
  const record = tracker.applications.find((item) => item.key === job.key);
  const shareUrl = () =>
    job.captured ? job.url : new URL(`#${job.key}`, location.href).href;
  return (
    <article className="job-detail" aria-label="Job details">
      <div className="job-intro">
        <button type="button" className="link public-back" onClick={back}>
          <ArrowLeft size={16} /> All results
        </button>
        <div className="row between">
          <div className="row identity">
            <Logo large company={current.company} />
            <div>
              <strong>{current.company}</strong>
              <br />
              <small>{current.team || "Careers"}</small>
            </div>
          </div>
          <div className="actions compact">
            {dismiss}
            {bookmark}
            <IconButton
              label="Copy job link"
              icon={sharing === "copied" ? Check : Link2}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(shareUrl());
                  setSharing("copied");
                } catch {
                  setSharing("manual");
                }
              }}
            />
            {!!entry?.description && (
              <IconButton
                icon={Download}
                label="Export job for Rolelane"
                onClick={() =>
                  saveBlob(
                    `rolelane-job-${current.key}.json`,
                    JSON.stringify([
                      {
                        company: current.company,
                        title: current.title,
                        location: current.location,
                        url: current.url,
                        description: entry.description,
                      },
                    ]),
                    "application/json",
                  )
                }
              />
            )}
          </div>
        </div>
        {sharing === "manual" && (
          <input
            aria-label="Job link"
            className="text-input"
            readOnly
            value={shareUrl()}
            onFocus={(event) => event.target.select()}
          />
        )}
        <h2>{current.title}</h2>
        <div className="actions facts">
          <span>
            <MapPin size={15} />
            {current.location || "Location not specified"}
          </span>
          {current.mode && (
            <span>
              <Building2 size={15} />
              {current.mode}
            </span>
          )}
          {current.level && (
            <span>
              <BriefcaseBusiness size={15} />
              {current.level}
            </span>
          )}
        </div>
      </div>
      {entry ? (
        <OpeningBrief
          detail={entry}
          skills={skills}
          profile={desk.profile}
          edit={() => desk.edit(true)}
          applied={!!record}
        />
      ) : (
        <div className="job-scroll stack">
          {entry === null ? (
            <p role="status" className="warning">
              The employer has removed or changed this posting.
            </p>
          ) : failed ? (
            <div className="stack">
              <p role="status">
                The live description is unavailable. Check the employer listing
                for updates.
              </p>
              <Button icon={RefreshCw} onClick={() => setRetry(retry + 1)}>
                Retry
              </Button>
            </div>
          ) : (
            <p role="status">Loading description...</p>
          )}
        </div>
      )}
      <footer className="public-apply">
        <small>
          <span>
            {current.deadline
              ? `Closes ${dateLabel(current.deadline)}`
              : current.posted
                ? `Posted ${dateLabel(current.posted)}`
                : current.company}
          </span>
          <span>
            {current.captured ? "Imported by you" : "Source: Greenhouse"}
          </span>
        </small>
        {queueControl}
        {!record && entry?.description && (
          <Button
            icon={Sparkles}
            className="kit-action"
            onClick={() => {
              location.hash = job.key;
              desk.open(job.key);
            }}
          >
            {desk.drafts[job.key] ? "Review kit" : "Prepare kit"}
          </Button>
        )}
        <Button icon={ClipboardList} onClick={() => tracker.track(current)}>
          {record?.stage ?? "Track"}
        </Button>
        {entry !== null && (
          <a
            className="btn primary"
            href={current.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {record ? "View listing" : `Apply at ${current.company}`}
            <ArrowUpRight size={17} />
          </a>
        )}
      </footer>
    </article>
  );
}

export default function PublicJobs() {
  const { feeds, live, pending, unavailable, refresh } = useListings();
  const tracker = useApplications();
  const [filters, setFilters] = useState(defaultFilters);
  const [showFilters, setShowFilters] = useState(false);
  const [key, setKey] = useState("");
  const [view, setView] = useState<BoardView>("Jobs");
  const [sources, setSources] = useState(false);
  const [helper, setHelper] = useState(false);
  const [adding, setAdding] = useState(false);
  const [imports, setImports] = useState<Opening[]>([]);
  const savedOnly = view === "Saved";
  const [saved, setSaved] = useState<string[]>([]);
  const [skills, setSkills] = useState<string[]>([]);
  const applied = tracker.applications.map((item) => item.key);
  const agent = useSearchAgent(live, pending, refresh, skills, applied);
  const [sessionOnly, setSessionOnly] = useState(false);
  const [dark, setDark] = useState(false);
  const [limit, setLimit] = useState(35);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const follow = () => {
      const id = location.hash.slice(1);
      setKey(/^[a-z]+-\d+$/.test(id) ? id : "");
    };
    follow();
    if (/^#[a-z]+-\d+$/.test(location.hash))
      setFilters({ ...defaultFilters, country: "Worldwide" });
    window.addEventListener("hashchange", follow);
    try {
      const items: unknown = JSON.parse(
        localStorage.getItem(storageKey) ?? "[]",
      );
      if (Array.isArray(items))
        setSaved(
          items.filter(
            (item) => typeof item === "string" && /^[a-z]+-\d+$/.test(item),
          ),
        );
      setDark(localStorage.getItem("rolelane:public:theme") === "dark");
    } catch {
      setSessionOnly(true);
    }
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  const query = useDeferredValue(filters.query.trim().toLowerCase());
  const today = new Date().toISOString().slice(0, 10);
  const jobs = feeds
    .flatMap((feed) => feed.jobs)
    .concat(imports)
    .filter((job) => !job.deadline || job.deadline >= today);
  const desk = useApplicationDesk(
    jobs,
    live,
    agent.running ? agent.queue : [],
    setSkills,
  );
  const pool = jobs.filter((job) => {
    if (view === "Hidden") return agent.dismissed.includes(job.key);
    if (view === "Review") return agent.queue.includes(job.key);
    if (agent.dismissed.includes(job.key)) return false;
    return savedOnly ? saved.includes(job.key) : !applied.includes(job.key);
  });
  const matches = rankedJobs(pool, { ...filters, query }, skills);
  const missing =
    view === "Review" && !pending
      ? agent.queue.filter((id) => !jobs.some((job) => job.key === id))
      : [];
  const selected = key ? jobs.find((job) => job.key === key) : matches[0];
  const resetSelection = () => {
    if (location.hash) history.replaceState(null, "", location.pathname);
    setKey("");
  };
  const change = (next: Partial<SearchFilters>) => {
    resetSelection();
    setLimit(35);
    list.current?.scrollTo(0, 0);
    setFilters({ ...filters, ...next });
  };
  const go = (next: BoardView) => {
    setView(next);
    setShowFilters(false);
    change({
      ...defaultFilters,
      country: next === "Jobs" ? "India" : "Worldwide",
    });
  };
  const queueControl = (job: Opening) => {
    if (applied.includes(job.key)) return null;
    const queued = agent.queue.includes(job.key);
    return (
      <IconButton
        label={`${queued ? "Remove from" : "Add to"} review: ${job.title}`}
        icon={queued ? CircleCheck : ListPlus}
        active={queued}
        className="queue-tool"
        onClick={() => {
          agent.toggle(job);
          if ((view === "Review" || view === "Hidden") && key === job.key)
            resetSelection();
        }}
      />
    );
  };
  const hideControl = (job: Opening) => {
    const hidden = agent.dismissed.includes(job.key);
    return (
      <IconButton
        label={hidden ? "Restore job" : "Hide job"}
        icon={hidden ? Undo2 : EyeOff}
        onClick={() => {
          agent.dismiss(job.key);
          resetSelection();
        }}
      />
    );
  };
  const bookmark = (job: Opening) => {
    const active = saved.includes(job.key);
    return (
      <IconButton
        className="bookmark"
        icon={Bookmark}
        active={active}
        label={`${active ? "Unsave" : "Save"} ${job.title} at ${job.company}`}
        onClick={() => {
          const next = active
            ? saved.filter((item) => item !== job.key)
            : [...saved, job.key];
          setSaved(next);
          if (savedOnly && active && key === job.key) resetSelection();
          try {
            localStorage.setItem(storageKey, JSON.stringify(next));
          } catch {
            setSessionOnly(true);
          }
        }}
      />
    );
  };
  const select = (
    field: keyof typeof filters,
    label: string,
    options: string[],
  ) => (
    <select
      className="text-input"
      aria-label={label}
      value={filters[field]}
      onChange={(event) =>
        change({
          [field]: searchFilters.shape[field].parse(event.target.value),
        })
      }
    >
      {options.map((value) => (
        <option key={value}>{value}</option>
      ))}
    </select>
  );
  const checked = feeds.map((feed) => feed.checked).sort()[0];
  const status = agent.running
    ? "Running"
    : agent.rules.enabled
      ? "Needs skills"
      : agent.state.checked
        ? "Paused"
        : "Off";
  const used = agent.state.day === today ? agent.state.prepared.length : 0;
  const nav = (label: BoardView, Icon: typeof Compass, count?: number) => (
    <button
      type="button"
      aria-pressed={view === label}
      onClick={() => go(label)}
    >
      <Icon size={18} />
      <span>{label}</span>
      {count !== undefined && <b>{count}</b>}
    </button>
  );
  const defaults = {
    ...defaultFilters,
    country: view === "Jobs" ? ("India" as const) : ("Worldwide" as const),
  };
  const changed = Object.entries(defaults).some(
    ([name, value]) => filters[name as keyof SearchFilters] !== value,
  );
  return (
    <div className={`public-site${key ? " is-reading" : ""}`}>
      <aside className="public-header">
        <a href="./" className="public-logo">
          <Brand />
        </a>
        <strong className="public-section-label">Workspace</strong>
        <nav aria-label="Job search">
          {nav("Jobs", Compass)}
          {nav("Review", Inbox, agent.queue.length)}
          {nav(
            "Saved",
            Bookmark,
            saved.filter((id) => !agent.dismissed.includes(id)).length,
          )}
          <button type="button" onClick={() => tracker.track("all")}>
            <ClipboardList size={18} />
            <span>Applications</span> <b>{tracker.applications.length}</b>
          </button>
        </nav>
        <nav className="public-secondary" aria-label="More tools">
          {nav("Hidden", EyeOff, agent.dismissed.length)}
          <strong className="public-section-label">Automation</strong>
          <button onClick={() => agent.setEdit(true)}>
            <Radar size={18} />
            <span>Search agent</span>
          </button>
          <button onClick={() => desk.edit(true)}>
            <FileUser size={18} />
            <span>My profile</span>
            {desk.profile && <CircleCheck size={16} />}
          </button>
          <button onClick={() => setHelper(true)}>
            <Puzzle size={18} />
            <span>Autofill</span>
          </button>
          <button onClick={() => setSources(true)}>
            <Globe2 size={18} />
            <span>Job sources</span>
            <b>{feeds.length}</b>
          </button>
        </nav>
        <div className="public-meter">
          <div className="row between">
            <strong>Daily queue</strong>
            <small>
              {used} / {agent.rules.daily}
            </small>
          </div>
          <progress
            value={Math.min(used, agent.rules.daily)}
            max={agent.rules.daily}
            aria-label="Daily review progress"
          />
          <button type="button" onClick={() => agent.setEdit(true)}>
            <Radar size={16} />
            Agent: {status}
            <Settings2 size={15} />
          </button>
        </div>
      </aside>
      <main className="public-main">
        <header className="public-top">
          <a href="./" className="mobile-logo">
            <Brand />
          </a>
          <div className="public-fields">
            <label>
              <Search size={18} />
              <input
                aria-label="Search jobs"
                type="search"
                placeholder="Role or skill"
                value={filters.query}
                maxLength={150}
                onChange={(event) => change({ query: event.target.value })}
              />
            </label>
            <label>
              <MapPin size={18} />
              <input
                aria-label="City or location"
                type="search"
                placeholder="City"
                value={filters.location}
                maxLength={90}
                onChange={(event) => change({ location: event.target.value })}
              />
            </label>
            <label>
              <Globe2 size={18} />
              {select("country", "Search region", ["India", "Worldwide"])}
            </label>
          </div>
          <div className="public-utilities row">
            <IconButton
              label="Add job"
              icon={Plus}
              onClick={() => setAdding(true)}
            />
            <IconButton
              className="mobile-profile"
              label="Application profile"
              icon={FileUser}
              onClick={() => desk.edit(true)}
            />
            <SkillPicker
              skills={skills}
              apply={(values) => {
                setSkills(values);
                change({ sort: "Recommended" });
              }}
            />
            <IconButton
              label={dark ? "Light theme" : "Dark theme"}
              icon={dark ? Sun : Moon}
              onClick={() => {
                setDark(!dark);
                try {
                  localStorage.setItem(
                    "rolelane:public:theme",
                    dark ? "light" : "dark",
                  );
                } catch {
                  setSessionOnly(true);
                }
              }}
            />
          </div>
        </header>
        <section className="public-search">
          <FlightBand>
            <div className="flight-label">
              <Radar size={16} /> Search agent{" "}
              <b className={agent.running ? "running" : ""}>{status}</b>
            </div>
            <h1>
              {views[view]}{" "}
              <span className="title-count">
                {matches.length.toLocaleString("en-IN")}
              </span>
            </h1>
            <div className="actions">
              <Button
                primary
                icon={agent.running ? Settings2 : Sparkles}
                onClick={() => agent.setEdit(true)}
              >
                {agent.running
                  ? "Edit agent"
                  : agent.state.checked
                    ? "Agent settings"
                    : "Set up agent"}
              </Button>
              {agent.running && (
                <IconButton
                  icon={Pause}
                  label="Pause agent"
                  onClick={() =>
                    agent.configure({ ...agent.rules, enabled: false })
                  }
                />
              )}
              <button
                className="source-status"
                onClick={() => setSources(true)}
              >
                <span
                  className={unavailable.length ? "attention" : "healthy"}
                />
                {pending ? "Refreshing..." : `${feeds.length} employers`}{" "}
                {checked && !pending && (
                  <span className="public-time">{age(checked)}</span>
                )}
              </button>
            </div>
          </FlightBand>
          <div className="public-filter-bar">
            <Button
              className="public-filter-toggle"
              icon={SlidersHorizontal}
              onClick={() => setShowFilters(!showFilters)}
            >
              {showFilters ? "Done" : "Filters"}
            </Button>
            <button
              className="public-quick"
              aria-pressed={filters.level === "Early career"}
              onClick={() =>
                change({
                  level:
                    filters.level === "Early career"
                      ? "All levels"
                      : "Early career",
                })
              }
            >
              Early career
            </button>
            <div className={`public-filters${showFilters ? " expanded" : ""}`}>
              {select("level", "Career level", [
                "All levels",
                "Early career",
                "Internship",
                "Graduate",
              ])}
              {select("mode", "Work arrangement", [
                "Work mode",
                "Remote",
                "Hybrid",
                "On-site",
              ])}
              {select("company", "Company", [
                "All companies",
                ...employers.map((item) => item.name).sort(),
              ])}
              {select("posted", "Posting age", [
                "Any time",
                "24 hours",
                "3 days",
                "7 days",
                "30 days",
              ])}
              {select("sort", "Sort jobs", [
                "Recommended",
                "Newest",
                "Company",
              ])}
              <button
                className="link public-hidden"
                onClick={() => go("Hidden")}
              >
                <EyeOff size={16} />
                Hidden
              </button>
            </div>
            {changed && (
              <IconButton
                label="Reset filters"
                icon={X}
                onClick={() => change(defaults)}
              />
            )}
            <IconButton
              label="Refresh jobs"
              icon={RefreshCw}
              disabled={pending}
              className={pending ? "refreshing" : ""}
              onClick={refresh}
            />
          </div>
          {unavailable.length > 0 && (
            <small role="status">
              Refresh unavailable: {unavailable.join(", ")}. Earlier listings
              may be out of date.
            </small>
          )}
          {(sessionOnly || agent.temporary) && (
            <small role="status">
              Browser storage unavailable. Changes last for this tab only.
            </small>
          )}
        </section>
        <section className="public-content" aria-label="Job results">
          <div className="results" ref={list}>
            {missing.map((id) => (
              <div className="row between unavailable-job" key={id}>
                <small>{id} / Not in the latest feed</small>
                <IconButton
                  icon={X}
                  label={`Remove ${id} from review`}
                  onClick={() => agent.remove(id)}
                />
              </div>
            ))}
            {matches.slice(0, limit).map((job) => (
              <div
                key={job.key}
                className={`job-row${job.key === selected?.key ? " selected" : ""}`}
              >
                <a
                  className="job-select"
                  href={`#${job.key}`}
                  aria-current={job.key === selected?.key ? "true" : undefined}
                >
                  <Logo company={job.company} />
                  <span className="result-copy">
                    <strong>{job.title}</strong>
                    <span className="employer">{job.company}</span>
                  </span>
                  <span className="result-meta">
                    <MapPin size={14} />
                    {job.location || "Location not specified"}
                  </span>
                  <span className="result-bottom">
                    <span className={`tag${job.level ? " yes" : ""}`}>
                      {job.level || job.mode || job.team || "Open role"}
                    </span>
                    {skillCoverage(job, skills) !== undefined && (
                      <span className="public-fit">
                        {skillCoverage(job, skills)}% skills
                      </span>
                    )}
                    {desk.drafts[job.key] ? (
                      <span className="tag yes">Draft</span>
                    ) : desk.preparing === job.key ? (
                      <span className="tag">Preparing</span>
                    ) : desk.errors[job.key] ? (
                      <span className="tag attention">Check</span>
                    ) : (
                      agent.queue.includes(job.key) && (
                        <Inbox size={15} aria-label="In review" />
                      )
                    )}
                    {job.posted && (
                      <small title={dateLabel(job.posted)}>
                        {age(job.posted)}
                      </small>
                    )}
                  </span>
                </a>
                {bookmark(job)}
                {view === "Hidden" ? hideControl(job) : queueControl(job)}
              </div>
            ))}
            {matches.length > limit && (
              <Button
                className="public-more"
                onClick={() => setLimit(limit + 35)}
              >
                Show more jobs
              </Button>
            )}
            {!matches.length && (
              <Empty
                title={
                  pending
                    ? "Checking employers..."
                    : view === "Review" && !agent.queue.length
                      ? "Your review queue is clear"
                      : view === "Hidden" && !agent.dismissed.length
                        ? "No hidden jobs"
                        : savedOnly && !saved.length
                          ? "No saved jobs yet"
                          : "No matching jobs"
                }
              >
                {!pending && (
                  <Button
                    icon={Search}
                    onClick={() => {
                      setView("Jobs");
                      change({ ...defaultFilters, country: "Worldwide" });
                    }}
                  >
                    Browse all jobs
                  </Button>
                )}
              </Empty>
            )}
          </div>
          {selected ? (
            <OpeningDetails
              key={selected.key}
              job={selected}
              desk={desk}
              tracker={tracker}
              skills={skills}
              bookmark={bookmark(selected)}
              queueControl={queueControl(selected)}
              dismiss={hideControl(selected)}
              back={resetSelection}
            />
          ) : (
            <div className="job-detail">
              <Empty
                icon={BriefcaseBusiness}
                title={
                  pending
                    ? "Loading jobs..."
                    : key
                      ? "This job is no longer listed"
                      : "No job selected"
                }
              >
                {key && (
                  <Button icon={ArrowLeft} onClick={resetSelection}>
                    All results
                  </Button>
                )}
              </Empty>
            </div>
          )}
        </section>
        {agent.notice && (
          <div role="status" className="public-notice">
            {agent.notice}
          </div>
        )}
      </main>
      {adding && (
        <PublicIntake
          jobs={jobs}
          close={() => setAdding(false)}
          add={(job) => {
            if (!jobs.some((item) => item.key === job.key))
              setImports((items) => [job, ...items]);
            if (!applied.includes(job.key) && !agent.queue.includes(job.key))
              agent.toggle(job);
            go("Review");
            location.hash = job.key;
            setKey(job.key);
            setAdding(false);
          }}
        />
      )}
      <DeskDialogs desk={desk} applied={applied.includes(desk.target)} />
      {helper && (
        <LocalDialog title="Form assistant" close={() => setHelper(false)}>
          <AssistantSetup />
        </LocalDialog>
      )}
      {sources && (
        <LocalDialog title="Job sources" close={() => setSources(false)}>
          {employers.map((board) => {
            const feed = feeds.find((item) => item.slug === board.slug);
            return (
              <div className="row between" key={board.slug}>
                <div className="row">
                  <Logo company={board.name} />
                  <div>
                    <strong>{board.name}</strong>
                    <br />
                    <small>
                      {feed
                        ? `${feed.jobs.length} jobs / ${age(feed.checked)}`
                        : "Not checked"}
                    </small>
                  </div>
                </div>
                <span
                  className={`tag ${unavailable.includes(board.name) ? "attention" : "yes"}`}
                >
                  {pending
                    ? "Checking"
                    : unavailable.includes(board.name)
                      ? "Unavailable"
                      : "Live"}
                </span>
              </div>
            );
          })}
          <Button icon={RefreshCw} disabled={pending} onClick={refresh}>
            Refresh sources
          </Button>
        </LocalDialog>
      )}
      {agent.edit && (
        <AgentSettings
          agent={agent}
          filters={filters}
          jobs={live.flatMap((feed) => feed.jobs)}
          skills={skills}
          applied={applied}
        />
      )}
      {tracker.tracking && <Tracker state={tracker} />}
    </div>
  );
}
