"use client";

import { useDeferredValue, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  BriefcaseBusiness,
  Building2,
  Check,
  ClipboardList,
  Download,
  Globe2,
  Link2,
  MapPin,
  Moon,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import {
  employers,
  publicDetail,
  publicFeed,
  type Opening,
  type PublicFeed,
} from "../domain/public-jobs.ts";
import { securityTie } from "../domain/eligibility.ts";
import { SkillPicker, Tracker, useApplications } from "../ui/public-tools";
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

const defaultFilters = {
  query: "",
  location: "",
  country: "India",
  level: "All levels",
  mode: "Work mode",
  company: "All companies",
  sort: "Recommended",
};
const storageKey = "rolelane:public:bookmarks";

function useListings() {
  const [feeds, setFeeds] = useState<PublicFeed[]>([]);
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
              previous.current = data;
              setFeeds(data);
            }
          }
        } catch {
          if (signal.aborted) return;
        }
      }
      const failed: string[] = [];
      const next = await Promise.all(
        employers.map(async (employer) => {
          const prior = previous.current.find(
            (feed) => feed.slug === employer.slug,
          );
          try {
            return await publicFeed(
              employer,
              AbortSignal.any([signal, AbortSignal.timeout(15000)]),
              prior,
            );
          } catch {
            failed.push(employer.name);
            return prior;
          }
        }),
      );
      if (signal.aborted) return;
      previous.current = next.filter((feed) => feed !== undefined);
      setFeeds(previous.current);
      setUnavailable(failed);
      setPending(false);
    }
    void update();
    return () => controller.abort();
  }, [cycle]);
  return {
    feeds,
    pending,
    unavailable,
    refresh: () => setCycle((value) => value + 1),
  };
}

function OpeningDetails({
  job,
  bookmark,
  back,
  skills,
  tracker,
}: {
  job: Opening;
  bookmark: React.ReactNode;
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
  const shareUrl = () => new URL(`#${job.key}`, location.href).href;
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
      <div className="job-scroll stack">
        {current.skills.length > 0 && (
          <div className="stack compact">
            {skills.length > 0 && (
              <strong>
                {current.skills.filter((name) => skills.includes(name)).length}{" "}
                of {current.skills.length} role keywords matched
              </strong>
            )}
            <div className="tag-set">
              {current.skills.map((skill) => (
                <span
                  key={skill}
                  className={`tag${skills.includes(skill) ? " yes" : ""}`}
                >
                  {skill}
                </span>
              ))}
            </div>
          </div>
        )}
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
        ) : entry === undefined ? (
          <p role="status">Loading description...</p>
        ) : (
          <section className="public-description">
            <h3>About the role</h3>
            <p>
              {entry.description ||
                "See the full description on the employer website."}
            </p>
          </section>
        )}
      </div>
      <footer className="public-apply">
        <small>
          <span>
            {current.deadline
              ? `Closes ${dateLabel(current.deadline)}`
              : current.posted
                ? `Posted ${dateLabel(current.posted)}`
                : current.company}
          </span>
          <span>Source: Greenhouse</span>
        </small>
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
  const { feeds, pending, unavailable, refresh } = useListings();
  const tracker = useApplications();
  const [filters, setFilters] = useState(defaultFilters);
  const [showFilters, setShowFilters] = useState(false);
  const [key, setKey] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [saved, setSaved] = useState<string[]>([]);
  const [skills, setSkills] = useState<string[]>([]);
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
  const words = query.split(/\s+/).filter(Boolean);
  const city = (text: string) =>
    text
      .trim()
      .toLowerCase()
      .replaceAll("bengaluru", "bangalore")
      .replaceAll("gurugram", "gurgaon");
  const place = city(filters.location);
  const today = new Date().toISOString().slice(0, 10);
  const jobs = feeds
    .flatMap((feed) => feed.jobs)
    .filter((job) => !job.deadline || job.deadline >= today);
  const matches = jobs
    .filter((job) => {
      if (savedOnly && !saved.includes(job.key)) return false;
      if (filters.country === "India" && !job.india) return false;
      if (place && !city(job.location).includes(place)) return false;
      if (
        filters.company !== "All companies" &&
        job.company !== filters.company
      )
        return false;
      if (filters.mode !== "Work mode" && job.mode !== filters.mode)
        return false;
      if (
        filters.level === "Early career"
          ? !job.level
          : filters.level !== "All levels" && filters.level !== job.level
      )
        return false;
      if (!words.length) return true;
      const index =
        `${job.title} ${job.company} ${job.team} ${job.location} ${job.skills.join(" ")}`.toLowerCase();
      return words.every((word) => index.includes(word));
    })
    .sort((left, right) => {
      if (filters.sort === "Company")
        return (
          left.company.localeCompare(right.company) ||
          left.title.localeCompare(right.title)
        );
      const recent = right.posted.localeCompare(left.posted);
      if (filters.sort === "Newest") return recent;
      if (skills.length) {
        const overlap = (job: Opening) =>
          job.skills.filter((skill) => skills.includes(skill)).length;
        const difference = overlap(right) - overlap(left);
        if (difference) return difference;
      }
      return (
        Number(!!right.level) - Number(!!left.level) ||
        recent ||
        securityTie(right.title) - securityTie(left.title)
      );
    });
  const selected = key ? jobs.find((job) => job.key === key) : matches[0];
  const resetSelection = () => {
    if (location.hash) history.replaceState(null, "", location.pathname);
    setKey("");
  };
  const change = (next: Partial<typeof defaultFilters>) => {
    resetSelection();
    setLimit(35);
    list.current?.scrollTo(0, 0);
    setFilters({ ...filters, ...next });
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
      onChange={(event) => change({ [field]: event.target.value })}
    >
      {options.map((value) => (
        <option key={value}>{value}</option>
      ))}
    </select>
  );
  const checked = feeds.map((feed) => feed.checked).sort()[0];
  return (
    <div className={`public-site${key ? " is-reading" : ""}`}>
      <header className="public-header">
        <div className="public-width">
          <a href="./">
            <Brand />
          </a>
          <nav aria-label="Job search">
            {[false, true].map((value) => (
              <button
                type="button"
                key={String(value)}
                aria-pressed={savedOnly === value}
                onClick={() => {
                  setSavedOnly(value);
                  change({
                    ...defaultFilters,
                    country: value ? "Worldwide" : "India",
                  });
                }}
              >
                {value ? (
                  <>
                    <Bookmark size={16} />
                    Saved <b>{saved.length}</b>
                  </>
                ) : (
                  <>
                    <BriefcaseBusiness size={16} />
                    Jobs
                  </>
                )}
              </button>
            ))}
            <button type="button" onClick={() => tracker.track("all")}>
              <ClipboardList size={16} />
              Applications <b>{tracker.applications.length}</b>
            </button>
          </nav>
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
      <main className="public-width public-main">
        <section className="public-search">
          <div className="row between">
            <h1>
              {savedOnly ? "Saved jobs" : "Find jobs"}{" "}
              <span>{matches.length.toLocaleString("en-IN")}</span>
            </h1>
            <div className="row">
              <small>
                {pending ? "Checking jobs..." : `${feeds.length} employers`}
                {checked && !pending && (
                  <span className="public-time"> / {age(checked)}</span>
                )}
              </small>
              <IconButton
                label="Refresh jobs"
                icon={RefreshCw}
                disabled={pending}
                onClick={refresh}
              />
            </div>
          </div>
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
                placeholder="City or location"
                value={filters.location}
                maxLength={90}
                onChange={(event) => change({ location: event.target.value })}
              />
            </label>
            <label>
              <Globe2 size={18} />
              {select("country", "Search region", ["India", "Worldwide"])}
            </label>
            <Button
              className="public-filter-toggle"
              icon={SlidersHorizontal}
              onClick={() => setShowFilters(!showFilters)}
            >
              Filters
            </Button>
          </div>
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
            <IconButton
              label="Reset filters"
              icon={X}
              onClick={() =>
                change({
                  ...defaultFilters,
                  country: savedOnly ? "Worldwide" : "India",
                })
              }
            />
            {select("sort", "Sort jobs", ["Recommended", "Newest", "Company"])}
          </div>
          {unavailable.length > 0 && (
            <small role="status">
              Refresh unavailable: {unavailable.join(", ")}. Earlier listings
              may be out of date.
            </small>
          )}
          {sessionOnly && (
            <small role="status">
              Browser storage unavailable. Changes last for this tab only.
            </small>
          )}
        </section>
        <section className="public-content" aria-label="Job results">
          <div className="results" ref={list}>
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
                    <span>{job.company}</span>
                  </span>
                  <span className="result-meta">
                    <MapPin size={14} />
                    {job.location || "Location not specified"}
                  </span>
                  <span className="result-bottom">
                    <span className={`tag${job.level ? " yes" : ""}`}>
                      {job.level || job.mode || job.team || "Open role"}
                    </span>
                    {skills.length ? (
                      <small>
                        {
                          job.skills.filter((skill) => skills.includes(skill))
                            .length
                        }{" "}
                        matched
                      </small>
                    ) : (
                      job.posted && <small>{dateLabel(job.posted)}</small>
                    )}
                  </span>
                </a>
                {bookmark(job)}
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
                    : savedOnly && !saved.length
                      ? "No saved jobs yet"
                      : "No matching jobs"
                }
              >
                {!pending && (
                  <Button
                    icon={Search}
                    onClick={() => {
                      setSavedOnly(false);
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
              tracker={tracker}
              skills={skills}
              bookmark={bookmark(selected)}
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
      </main>
      {tracker.tracking && <Tracker state={tracker} />}
    </div>
  );
}
