import { useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  FileUser,
  Inbox,
  ListChecks,
  Pause,
  Radar,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Workflow,
} from "lucide-react";
import { inboxStage, pending } from "../domain/application.ts";
import {
  draftBudget,
  preferencesSchema,
  type Preferences,
} from "../domain/workspace.ts";
import { age, Button, CheckField, Empty, Field, Logo, useApp } from "./shared";
import { FlightBand } from "./flight";

function Controls() {
  const { data, run, busy } = useApp();
  const settings = data.workspace.preferences;
  const [interval, setInterval] = useState(settings.interval);
  const [auto, setAuto] = useState(!!settings.autoDraft);
  const [daily, setDaily] = useState(settings.dailyDraftLimit ?? 0);
  const budget = draftBudget(data.workspace);
  const changed =
    interval !== settings.interval ||
    daily !== budget.limit ||
    auto !== !!settings.autoDraft;
  const canSchedule =
    settings.boards.length || settings.catalog || settings.readExports;
  async function save(next: Preferences) {
    await run(
      { action: "preferences", settings: next, campaign: "" },
      "Automation settings saved",
    );
  }
  return (
    <section className="stack control-schedule">
      <div className="row between">
        <h2>Schedule</h2>
        <span className="tag">
          {data.local ? "This browser" : "Hosted worker"}
        </span>
      </div>
      <Field label="Search frequency">
        <select
          value={interval}
          onChange={(event) =>
            setInterval(
              preferencesSchema.shape.interval.parse(
                Number(event.target.value),
              ),
            )
          }
        >
          <option value={0}>Manual only</option>
          {[1, 5, 15].map((minutes) => (
            <option key={minutes} value={minutes / 60}>
              Every {minutes} {minutes === 1 ? "minute" : "minutes"}
            </option>
          ))}
          {[6, 12, 24].map((hours) => (
            <option key={hours} value={hours}>
              Every {hours} hours
            </option>
          ))}
        </select>
      </Field>
      {!!interval && !canSchedule && (
        <p className="warning">
          Choose a permitted source before scheduling scans.
        </p>
      )}
      <CheckField
        checked={auto}
        onChange={setAuto}
        label="Prepare eligible roles automatically"
      />
      <Field label={`Daily draft limit: ${daily || "No personal cap"}`}>
        <input
          aria-label="Daily draft limit"
          type="range"
          min={0}
          max={100}
          step={1}
          disabled={!auto}
          value={daily}
          onChange={(event) => setDaily(Number(event.target.value))}
        />
      </Field>
      <small>{budget.used} automatic drafts today / Resets 00:00 UTC</small>
      {budget.resume && (
        <p className="inline-tip">
          Daily limit reached. Next preparation window:{" "}
          {new Date(budget.resume).toLocaleString()}.
        </p>
      )}
      <div className="actions">
        <Button
          primary
          icon={Check}
          disabled={!!busy || !changed || (!!interval && !canSchedule)}
          onClick={() =>
            void save({
              ...settings,
              interval,
              dailyDraftLimit: daily,
              autoDraft: auto,
              freeAI: auto && !!settings.freeAI,
            })
          }
        >
          Save automation
        </Button>
        <Button
          icon={Pause}
          disabled={!!busy || (!settings.interval && !settings.autoDraft)}
          onClick={() =>
            void save({
              ...settings,
              interval: 0,
              autoDraft: false,
              freeAI: false,
            })
          }
        >
          Pause all
        </Button>
      </div>
      <small>
        Individual approval required for every submission.{" "}
        {data.local
          ? "Local scans run with this tab open and dialogs closed."
          : "Scheduled scans require a running worker."}
      </small>
    </section>
  );
}

export function AutomationCenter() {
  const { data, navigate, open, run, busy } = useApp();
  const { workspace } = data;
  const { preferences, jobs, profile } = workspace;
  const configured = profile.confirmed && !workspace.sample;
  const sources = [
    ...preferences.boards.map((board) => `${board.provider}:${board.slug}`),
    ...(preferences.catalog ? ["Map"] : []),
    ...(preferences.readExports ? ["Exports"] : []),
  ];
  const problems = sources.filter((id) => workspace.feeds?.[id]?.failures);
  const candidates = jobs.filter(inboxStage);
  const waiting = candidates.filter((job) => inboxStage(job) === "Preparing");
  const review = candidates.filter((job) => inboxStage(job) === "For review");
  const attention = candidates.filter(
    (job) => inboxStage(job) === "Needs attention",
  );
  const active = preferences.interval || preferences.autoDraft;
  const ranking =
    data.ai &&
    preferences.freeAI &&
    preferences.autoDraft &&
    (preferences.rankingProvider ?? "Workers AI Free") === data.aiProvider;
  return (
    <div className="control-center">
      <FlightBand>
        <div className="flight-label">
          <Workflow size={17} />
          Automation{" "}
          <b className={configured && active ? "running" : ""}>
            {!configured ? "Profile needed" : active ? "Enabled" : "Paused"}
          </b>
        </div>
        <h1>Application agent</h1>
        <div className="actions">
          <Button primary icon={Radar} onClick={() => open("scan")}>
            Scan jobs
          </Button>
          <Button icon={SlidersHorizontal} onClick={() => open("preferences")}>
            Search rules
          </Button>
        </div>
      </FlightBand>
      <div className="workspace-page stack">
        <nav className="agent-counts" aria-label="Agent pipeline">
          {[
            {
              name: "Sources",
              value: sources.length,
              action: () => open("scan"),
              icon: Radar,
            },
            {
              name: "Preparing",
              value: waiting.length,
              action: () => navigate("approvals", waiting[0]?.id),
              icon: Clock3,
            },
            {
              name: "For review",
              value: review.length,
              action: () => navigate("approvals", review[0]?.id),
              icon: Inbox,
            },
            {
              name: "Needs attention",
              value: attention.length,
              action: () => navigate("approvals", attention[0]?.id),
              icon: CircleAlert,
            },
          ].map(({ name, value, action, icon: Icon }) => (
            <button key={name} onClick={action}>
              <span className="row">
                <Icon size={17} />
                {name}
              </span>
              <strong>{value}</strong>
            </button>
          ))}
        </nav>
        <div className="control-columns">
          <div className="stack">
            <h2>Setup</h2>
            <div className="data-list">
              {[
                {
                  title: "Candidate profile",
                  detail: configured
                    ? `${profile.name} / ${profile.layout === "letter-v1" ? "Overleaf Letter" : "Standard"}`
                    : "Confirm your own resume",
                  icon: FileUser,
                  action: () => open("profile"),
                },
                {
                  title: "Target roles",
                  detail: `${preferences.earlyTech ? "Technology internships and graduates" : preferences.roles || "Any title"} / ${preferences.places || "Any location"} / ${preferences.minimumFit}% minimum fit`,
                  icon: SlidersHorizontal,
                  action: () => open("preferences"),
                },
                {
                  title: "Source health",
                  detail: `${problems.length} unavailable / ${workspace.lastScan ? `Last scan ${age(workspace.lastScan)}` : "No scans yet"}`,
                  icon: Radar,
                  action: () => open("scan"),
                },
                {
                  title: "Draft engine",
                  detail: ranking
                    ? `${data.aiProvider} / ${Math.max(0, data.limit - data.used)} calls left`
                    : "Local evidence ranking",
                  icon: Sparkles,
                  action: () => open("preferences"),
                },
                {
                  title: "Connections",
                  detail: `Telegram ${data.telegram?.connected ? "connected" : "off"} / LinkedIn ${data.linkedIn ? "connected" : "off"}`,
                  icon: Settings2,
                  action: () => navigate("settings"),
                },
              ].map(({ title, detail, icon: Icon, action }) => (
                <button key={title} className="control-row" onClick={action}>
                  <Icon size={18} />
                  <span>
                    <strong>{title}</strong>
                    <small>{detail}</small>
                  </span>
                  <ChevronRight size={16} />
                </button>
              ))}
            </div>
          </div>
          <Controls
            key={`${preferences.interval}-${preferences.autoDraft}-${preferences.dailyDraftLimit}`}
          />
        </div>
        <div className="row between">
          <h2>Up next</h2>
          <Button icon={ArrowRight} onClick={() => navigate("approvals")}>
            Approval inbox
          </Button>
        </div>
        {!candidates.length ? (
          <Empty icon={ListChecks} title="Your queue is clear">
            <Button
              primary
              icon={configured ? Radar : FileUser}
              onClick={() => open(configured ? "scan" : "profile")}
            >
              {configured ? "Find jobs" : "Set up profile"}
            </Button>
          </Empty>
        ) : (
          <div className="data-list">
            {[...attention, ...review, ...waiting].slice(0, 10).map((job) => (
              <button
                className="control-row"
                key={job.id}
                onClick={() => navigate("approvals", job.id)}
              >
                <Logo company={job.company} />
                <span>
                  <strong>{job.title}</strong>
                  <small>
                    {job.company} /{" "}
                    {pending(job)
                      ? "Reconcile delivery"
                      : job.automation?.reason || inboxStage(job)}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        )}
        {data.local &&
          configured &&
          !!waiting.length &&
          preferences.autoDraft &&
          !draftBudget(workspace).resume && (
            <div className="actions">
              <Button
                icon={Sparkles}
                disabled={!!busy}
                onClick={() => void run({ action: "prepareNext" })}
              >
                Prepare next draft
              </Button>
            </div>
          )}
      </div>
    </div>
  );
}
