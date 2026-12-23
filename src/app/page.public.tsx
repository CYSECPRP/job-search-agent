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
  indexOrigin,
  indexRequest,
  publicDetail,
  publicFeed,
  pullIndex,
  trustedFeeds,
  visibleJobs,
  type Opening,
  type PublicFeed,
} from "../domain/public-jobs.ts";
import {
  defaultFilters,
  freshJobs,
  rankedJobs,
  searchFilters,
  skillCoverage,
  type SearchFilters,
} from "../domain/job-agent.ts";
import { AgentSettings, useSearchAgent } from "../ui/public-agent";
import { coverage, JobSources, type Connection } from "../ui/public-directory";
import { sourceFor } from "../domain/public-sources.ts";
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
  const cursor = useRef("");
  const [connection, connect] = useState<Connection>("Connecting");
  const [cycle, setCycle] = useState(0);
  const [pending, setPending] = useState(true);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const base = indexOrigin();
    let busy = false;
    async function update(background = false) {
      if (
        busy ||
        signal.aborted ||
        (background && document.visibilityState === "hidden")
      )
        return;
      busy = true;
      if (!background) setPending(true);
      if (!previous.current.length || !base) {
        try {
          const snapshot = await fetch("./openings.json", indexRequest(signal));
          if (snapshot.ok) {
            const data = trustedFeeds(await snapshot.json());
            if (signal.aborted) return;
            if (data.length) {
              const merged = new Map(
                previous.current.map((feed) => [feed.slug, feed]),
              );
              for (const feed of data)
                if ((merged.get(feed.slug)?.checked ?? "") <= feed.checked)
                  merged.set(feed.slug, feed);
              previous.current = [...merged.values()];
              setFeeds(previous.current);
            }
          }
        } catch {
          if (signal.aborted) return;
        }
      }
      if (base) {
        try {
          const result = await pullIndex(
            base,
            previous.current,
            cursor.current,
            signal,
          );
          if (signal.aborted) return;
          cursor.current = result.cursor;
          previous.current = result.feeds;
          setFeeds(result.feeds);
          setLive(result.feeds);
          connect("Index online");
        } catch {
          if (signal.aborted) return;
          setLive([]);
          connect("Offline");
        } finally {
          if (!signal.aborted) setPending(false);
          busy = false;
        }
        return;
      }
      connect("Snapshot");
      if (background) {
        busy = false;
        return;
      }
      const failed: string[] = [];
      const next = new Map(previous.current.map((feed) => [feed.slug, feed]));
      const fresh: PublicFeed[] = [];
      for (let start = 0; start < employers.length; start += 6) {
        if (signal.aborted) return;
        await Promise.all(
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
              if (signal.aborted) return;
              const checked = {
                ...result,
                jobs: result.jobs.map((job) => ({
                  ...job,
                  verified: result.checked,
                  unconfirmed: false,
                })),
              };
              fresh.push(checked);
              next.set(result.slug, checked);
              setFeeds([...next.values()]);
            } catch {
              failed.push(employer.name);
              if (prior)
                next.set(prior.slug, { ...prior, status: "unavailable" });
            }
          }),
        );
      }
      if (signal.aborted) return;
      previous.current = [...next.values()];
      setFeeds(previous.current);
      setLive(fresh);
      setUnavailable(failed);
      setPending(false);
      busy = false;
    }
    void update();
    const resume = () => void update(true);
    const timer = setInterval(resume, base ? 15000 : 300000);
    document.addEventListener("visibilitychange", resume);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [cycle]);
  return {
    feeds,
    live,
    pending,
    connection,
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
            {current.captured
              ? "Imported by you"
              : `Source: ${sourceFor(current.origin?.board)?.provider ?? "Greenhouse"}`}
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
  const { feeds, live, pending, unavailable, refresh, connection } =
    useListings();
  const summary = coverage(feeds, live, connection);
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
  const jobs = [...visibleJobs(feeds), ...imports];
  const cached = new Set(
    summary.rows
      .filter((row) => !["Checked", "Partial"].includes(row.status))
      .map((row) => row.key),
  );
  const desk = useApplicationDesk(
    jobs,
    live,
    agent.running ? agent.queue : [],
    setSkills,
    agent.rules,
    skills,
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
      family: next === "Jobs" ? "All tech" : "All roles",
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
    family: view === "Jobs" ? ("All tech" as const) : ("All roles" as const),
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
            <b>{summary.hiring}</b>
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
                  className={
                    connection !== "Index online" ? "attention" : "healthy"
                  }
                />
                {pending
                  ? "Refreshing..."
                  : `${summary.hiring} hiring in India`}{" "}
                {!pending && <span className="public-time">{connection}</span>}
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
              {select(
                "family",
                "Tech family",
                searchFilters.shape.family.unwrap().options,
              )}
              {select(
                "level",
                "Career level",
                searchFilters.shape.level.unwrap().options,
              )}
              {select(
                "contract",
                "Employment type",
                searchFilters.shape.contract.unwrap().options,
              )}
              {select("mode", "Work arrangement", [
                "Work mode",
                "Remote",
                "Hybrid",
                "On-site",
              ])}
              {select("company", "Company", [
                "All companies",
                ...summary.companies,
              ])}
              {select(
                "posted",
                "Posting age",
                searchFilters.shape.posted.unwrap().options,
              )}
              {select(
                "sort",
                "Sort jobs",
                searchFilters.shape.sort.unwrap().options,
              )}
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
          {connection === "Offline" && (
            <small role="status">
              Live index unavailable. Showing the last snapshot.
            </small>
          )}
          {unavailable.length > 0 && (
            <small role="status">
              Refresh unavailable: {unavailable.slice(0, 2).join(", ")}
              {unavailable.length > 2
                ? ` and ${unavailable.length - 2} more`
                : ""}
              . Earlier listings may be out of date.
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
                      {job.level ||
                        job.experience ||
                        job.mode ||
                        job.family ||
                        job.team ||
                        "Open role"}
                    </span>
                    {cached.has(job.origin?.board ?? job.key.split("-")[0]) && (
                      <span className="tag attention">Cached</span>
                    )}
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
                    {(job.posted || job.firstSeen) && (
                      <small
                        title={`${job.posted ? "Posted" : "First seen"} ${dateLabel(job.posted || job.firstSeen!)}${job.verified ? ` / Verified ${age(job.verified)}` : ""}`}
                      >
                        {job.posted
                          ? age(job.posted)
                          : `Seen ${age(job.firstSeen!)}`}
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
        <JobSources
          summary={summary}
          pending={pending}
          refresh={refresh}
          close={() => setSources(false)}
          choose={(company) => {
            setSources(false);
            setView("Jobs");
            setShowFilters(false);
            change({ ...defaultFilters, company });
          }}
        />
      )}
      {agent.edit && (
        <AgentSettings
          companyNames={summary.companies}
          agent={agent}
          filters={filters}
          jobs={freshJobs(live)}
          skills={skills}
          applied={applied}
        />
      )}
      {tracker.tracking && <Tracker state={tracker} />}
    </div>
  );
}
