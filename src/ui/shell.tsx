"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  Bell,
  Bookmark,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  ChevronRight,
  Compass,
  FileStack,
  FlaskConical,
  Inbox,
  ListChecks,
  Menu,
  MessagesSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Search,
  Settings2,
  Sparkles,
  Sun,
  Target,
  Workflow,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import { followUp } from "../domain/workspace.ts";
import { inboxStage } from "../domain/application.ts";
import { Brand, IconButton, useApp, views, type View } from "./shared";
import { Intake } from "./intake";
import { KitDialogs } from "./kit";
import { FollowDialogs } from "./follow";

const links: [View, LucideIcon][] = [
  ["today", ListChecks],
  ["matches", Compass],
  ["automation", Workflow],
  ["approvals", Inbox],
  ["saved", Bookmark],
  ["tracker", BriefcaseBusiness],
  ["tools", Wrench],
  ["documents", FileStack],
  ["interviews", MessagesSquare],
  ["skills", Target],
  ["insights", ChartNoAxesCombined],
];

export function Shell({ children }: { children: ReactNode }) {
  const {
    data: { workspace },
    navigate,
    view,
    open,
    query,
    setQuery,
    busy,
  } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [dark, setDark] = useState(
    () =>
      typeof window !== "undefined" &&
      localStorage.getItem("rolelane-theme") === "dark",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("rolelane-theme", dark ? "dark" : "light");
  }, [dark]);
  const { profile, jobs, preferences } = workspace;
  const initial = profile.name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
  const due = jobs.filter(
    (job) =>
      job.stage === "Ready" ||
      (followUp(job, preferences.followDays) ?? Infinity) <= Date.now() ||
      job.stage === "Interview",
  ).length;
  const go = (next: View) => {
    setDrawer(false);
    setQuery("");
    navigate(next);
  };
  const link = ([key, Icon]: [View, LucideIcon]) => (
    <button
      title={views[key]}
      key={key}
      className="nav-item"
      aria-current={view === key ? "page" : undefined}
      onClick={() => go(key)}
    >
      <Icon size={19} strokeWidth={1.8} />
      <span>{views[key]}</span>
      {key === "approvals" && <b>{jobs.filter(inboxStage).length}</b>}
      {key === "saved" && (
        <b>
          {jobs.filter((job) => job.saved && job.stage !== "Hidden").length}
        </b>
      )}
      {key === "tracker" && (
        <b>
          {
            jobs.filter(
              (job) => !["New", "Saved", "Hidden"].includes(job.stage),
            ).length
          }
        </b>
      )}
    </button>
  );
  return (
    <div
      className={`layout ${collapsed ? "collapsed" : ""}${drawer ? " drawer-open" : ""}`}
      onKeyDown={(event) => {
        if (event.key === "Escape") setDrawer(false);
      }}
    >
      {drawer && (
        <button
          className="scrim"
          aria-label="Dismiss navigation"
          onClick={() => setDrawer(false)}
        />
      )}
      <aside className="rail">
        <div className="rail-head">
          <button aria-label="Rolelane home" onClick={() => go("matches")}>
            <Brand />
          </button>
          <IconButton
            icon={PanelLeftClose}
            label="Collapse navigation"
            className="rail-toggle"
            onClick={() => setCollapsed(true)}
          />
          <IconButton
            icon={X}
            label="Close navigation"
            className="mobile"
            onClick={() => setDrawer(false)}
          />
        </div>
        <nav aria-label="Workspace">
          <h2>Workspace</h2>
          {links.slice(0, 6).map(link)}
          <h2>Career tools</h2>
          {links.slice(6).map(link)}
        </nav>
        <div className="rail-tail">
          <button
            className="agent-state"
            title="Search preferences"
            onClick={() => {
              setDrawer(false);
              open("preferences");
            }}
          >
            <span>
              <Radar size={17} />
              Search agent
            </span>
            <span className="schedule">
              {preferences.interval
                ? `Every ${Math.round(preferences.interval * 60)} min`
                : "Manual scans"}{" "}
              <ChevronRight size={14} />
            </span>
          </button>
          <div className="rail-settings">
            {link(["settings", Settings2])}
            <IconButton
              icon={dark ? Sun : Moon}
              label={dark ? "Light theme" : "Dark theme"}
              onClick={() => setDark(!dark)}
            />
          </div>
          <button
            className="profile-nav"
            title="My profile"
            onClick={() => go("profile")}
          >
            <span className="avatar">{initial || "ME"}</span>
            <span>
              <strong>{profile.name || "My profile"}</strong>
              <small>
                {workspace.sample
                  ? "Sample profile"
                  : profile.email || "Set up profile"}
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
        </div>
      </aside>
      <main className="main-pane">
        <header className="topbar">
          <IconButton
            icon={Menu}
            label="Open navigation"
            className="mobile"
            onClick={() => setDrawer(true)}
          />
          <button
            className="mobile mobile-brand"
            title="Rolelane"
            onClick={() => go("matches")}
          >
            <Brand />
          </button>
          {collapsed && (
            <IconButton
              icon={PanelLeftOpen}
              label="Expand navigation"
              className="expand"
              onClick={() => setCollapsed(false)}
            />
          )}
          <div className="global-search">
            <Search size={19} />
            <input
              aria-label="Search jobs and companies"
              type="search"
              placeholder="Search jobs"
              value={query}
              onChange={(event) => {
                if (!["matches", "saved", "approvals"].includes(view))
                  navigate("matches");
                setQuery(event.target.value);
              }}
            />
          </div>
          {workspace.sample && (
            <button
              className="sample"
              onClick={() => open("profile")}
              title="Replace sample data with your own resume"
            >
              <FlaskConical size={14} />
              Sample data
            </button>
          )}
          <button
            className="ask"
            aria-label="Ask agent"
            onClick={() => open("agent")}
          >
            <Sparkles size={16} />
            <span>Ask agent</span>
          </button>
          <div className="reminders">
            <IconButton
              label="View reminders"
              icon={Bell}
              onClick={() => go("today")}
            />
            {due > 0 && <i />}
          </div>
        </header>
        {!!busy && (
          <div
            className="progress"
            role="progressbar"
            aria-label="Updating workspace"
          />
        )}
        <div className="content">{children}</div>
      </main>
      <Intake />
      <KitDialogs />
      <FollowDialogs />
    </div>
  );
}
