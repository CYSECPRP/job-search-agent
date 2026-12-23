import { useEffect, useEffectEvent, useState } from "react";
import { Check, Clock3, Pause, Play, Radar, RotateCcw } from "lucide-react";
import {
  agentRules,
  agentState,
  planReview,
  rankedJobs,
  searchFilters,
  type AgentRules,
  type AgentState,
  type SearchFilters,
} from "../domain/job-agent.ts";
import type { Opening, PublicFeed } from "../domain/public-jobs.ts";
import { age, Button, Field, IconButton } from "./shared";
import { LocalDialog } from "./public-tools";

const storage = "rolelane:public:agent";

export function useSearchAgent(
  live: PublicFeed[],
  pending: boolean,
  refresh: () => void,
  skills: string[],
  applied: string[],
) {
  const [state, setState] = useState<AgentState>(() => agentState.parse({}));
  const [ready, setReady] = useState(false);
  const [temporary, setTemporary] = useState(false);
  const [edit, setEdit] = useState(false);
  const [notice, setNotice] = useState("");
  const { rules, dismissed } = state;
  const blocked = !!rules.minimum && !skills.length;
  const running = rules.enabled && !blocked;
  const queue = state.queue.filter((id) => !applied.includes(id));

  useEffect(() => {
    function load(event?: StorageEvent) {
      if (event?.key && event.key !== storage) return;
      try {
        setState(
          agentState.parse(JSON.parse(localStorage.getItem(storage) ?? "{}")),
        );
      } catch {
        setTemporary(true);
      }
    }
    load();
    setReady(true);
    window.addEventListener("storage", load);
    return () => window.removeEventListener("storage", load);
  }, []);

  function store(next: AgentState) {
    setState(next);
    try {
      localStorage.setItem(
        storage,
        JSON.stringify({
          ...next,
          queue: next.queue.filter((id) => !id.startsWith("manual-")),
          dismissed: next.dismissed.filter((id) => !id.startsWith("manual-")),
        }),
      );
    } catch {
      setTemporary(true);
    }
  }

  const scan = useEffectEvent(() => {
    if (!running || !live.length || !ready || pending) return;
    const next = planReview(state, live, skills, applied);
    const additions = next.queue.length - queue.length;
    if (additions > 0)
      setNotice(
        `${additions} new ${additions === 1 ? "role" : "roles"} ready for review`,
      );
    store(next);
  });
  useEffect(() => {
    scan();
  }, [pending, ready, skills, rules.enabled]);

  const runIfIdle = useEffectEvent(() => {
    if (!pending && document.visibilityState === "visible") refresh();
  });
  useEffect(() => {
    if (!running || !ready) return;
    const period = rules.interval * 60000;
    const timer = setInterval(runIfIdle, period);
    const onFocus = () => {
      if (!state.checked || Date.now() - Date.parse(state.checked) >= period)
        runIfIdle();
    };
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [running, ready, rules.interval, state.checked]);

  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timeout);
  }, [notice]);

  function configure(next: AgentRules) {
    store({ ...state, rules: next, queue });
    setEdit(false);
    if (next.enabled) refresh();
    else setNotice("Search agent paused");
  }
  function toggle(job: Opening) {
    if (applied.includes(job.key)) return;
    const active = queue.includes(job.key);
    if (!active && queue.length >= 100)
      return setNotice("Review queue full. Remove a job to add another.");
    store({
      ...state,
      queue: active
        ? queue.filter((id) => id !== job.key)
        : [...queue, job.key],
      dismissed: dismissed.filter((id) => id !== job.key),
    });
    setNotice(active ? "Removed from review" : "Added to review");
  }
  function dismiss(id: string) {
    const restoring = dismissed.includes(id);
    store({
      ...state,
      dismissed: restoring
        ? dismissed.filter((key) => key !== id)
        : [id, ...dismissed].slice(0, 2000),
      queue: queue.filter((key) => key !== id),
    });
    setNotice(restoring ? "Restored to jobs" : "Moved to hidden jobs");
  }
  return {
    state,
    rules,
    queue,
    dismissed,
    toggle,
    dismiss,
    configure,
    edit,
    setEdit,
    blocked,
    running,
    temporary,
    notice,
    clear: () => {
      store(agentState.parse({}));
      setEdit(false);
    },
    remove: (id: string) =>
      store({ ...state, queue: queue.filter((key) => key !== id) }),
  };
}

export type SearchAgent = ReturnType<typeof useSearchAgent>;

export function AgentSettings({
  companyNames,
  agent,
  filters,
  jobs,
  skills,
  applied,
}: {
  companyNames: string[];
  agent: SearchAgent;
  filters: SearchFilters;
  jobs: Opening[];
  skills: string[];
  applied: string[];
}) {
  const [draft, setDraft] = useState(agent.rules);
  const [confirmClear, setConfirmClear] = useState(false);
  const update = (change: Partial<AgentRules>) =>
    setDraft({ ...draft, ...change });
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const preview = planReview(
    { ...agent.state, rules: { ...draft, enabled: true } },
    [{ slug: "preview", checked: new Date(now).toISOString(), jobs }],
    skills,
    applied,
    now,
  );
  const count = preview.queue.filter(
    (key) => !agent.queue.includes(key),
  ).length;
  const used = agent.state.day === today ? agent.state.prepared.length : 0;
  const waiting = !!draft.minimum && !skills.length;
  return (
    <LocalDialog title="Search agent" close={() => agent.setEdit(false)}>
      <div className="row between">
        <span className="tag yes">
          <Radar size={15} />
          {rankedJobs(jobs, draft, skills).length} in search
        </span>
        <button type="button" className="link" onClick={() => update(filters)}>
          Use current filters
        </button>
      </div>
      <div className="form-grid">
        <Field full label="Roles or skills (comma separates searches)">
          <input
            maxLength={150}
            placeholder="Software intern, cloud security, data analyst"
            value={draft.query}
            onChange={(event) => update({ query: event.target.value })}
          />
        </Field>
        <Field label="Region">
          <select
            value={draft.country}
            onChange={(event) =>
              update({
                country: searchFilters.shape.country.parse(event.target.value),
              })
            }
          >
            <option>India</option>
            <option>Worldwide</option>
          </select>
        </Field>
        <Field label="Cities">
          <input
            placeholder="Pune, Bengaluru"
            maxLength={90}
            value={draft.location}
            onChange={(event) => update({ location: event.target.value })}
          />
        </Field>
        <Field label="Tech family">
          <select
            value={draft.family}
            onChange={(event) =>
              update({
                family: searchFilters.shape.family.parse(event.target.value),
              })
            }
          >
            {searchFilters.shape.family.unwrap().options.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
        <Field label="Employment type">
          <select
            value={draft.contract}
            onChange={(event) =>
              update({
                contract: searchFilters.shape.contract.parse(
                  event.target.value,
                ),
              })
            }
          >
            {searchFilters.shape.contract.unwrap().options.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
        <Field label="Experience">
          <select
            value={draft.level}
            onChange={(event) =>
              update({
                level: searchFilters.shape.level.parse(event.target.value),
              })
            }
          >
            {searchFilters.shape.level.unwrap().options.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </Field>
        <Field label="Work arrangement">
          <select
            value={draft.mode}
            onChange={(event) =>
              update({
                mode: searchFilters.shape.mode.parse(event.target.value),
              })
            }
          >
            {searchFilters.shape.mode.unwrap().options.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </Field>
        <Field label="Employer">
          <select
            value={draft.company}
            onChange={(event) => update({ company: event.target.value })}
          >
            <option>All companies</option>
            {companyNames.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
        <Field label="Posted within">
          <select
            value={draft.posted}
            onChange={(event) =>
              update({
                posted: searchFilters.shape.posted.parse(event.target.value),
              })
            }
          >
            {searchFilters.shape.posted.unwrap().options.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </Field>
        <Field full label="Exclude titles, teams or companies">
          <input
            maxLength={250}
            placeholder="Staff, agency, sales"
            value={draft.exclude}
            onChange={(event) => update({ exclude: event.target.value })}
          />
        </Field>
        <Field label={`Min. skill coverage: ${draft.minimum}%`}>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={draft.minimum}
            onChange={(event) =>
              update({ minimum: Number(event.target.value) })
            }
          />
        </Field>
        <Field label={`Daily review limit: ${draft.daily}`}>
          <input
            type="range"
            min={1}
            max={30}
            value={draft.daily}
            onChange={(event) => update({ daily: Number(event.target.value) })}
          />
        </Field>
        <Field full label="Scan frequency while this tab is active">
          <select
            value={draft.interval}
            onChange={(event) =>
              update({
                interval: agentRules.shape.interval.parse(
                  Number(event.target.value),
                ),
              })
            }
          >
            {[5, 15, 30, 60].map((value) => (
              <option key={value} value={value}>
                Every {value} minutes
              </option>
            ))}
          </select>
        </Field>
      </div>
      {waiting && (
        <p className="warning">Add your skills to use a minimum coverage.</p>
      )}
      <div className="stack compact agent-preview">
        <strong>{count} eligible for the next review batch</strong>
        <small>
          <Clock3 size={14} /> {used} queued today (UTC)
          {agent.state.checked && ` / Last scan ${age(agent.state.checked)}`}
        </small>
        <small>
          Search rules and job IDs stay in this browser. Nothing is submitted
          automatically.
        </small>
      </div>
      <div className="actions">
        {confirmClear ? (
          <Button danger onClick={agent.clear}>
            Clear rules, queue and hidden jobs
          </Button>
        ) : (
          <IconButton
            icon={RotateCcw}
            label="Reset search agent"
            onClick={() => setConfirmClear(true)}
          />
        )}
        {agent.rules.enabled && (
          <Button
            icon={Pause}
            onClick={() => agent.configure({ ...agent.rules, enabled: false })}
          >
            Pause
          </Button>
        )}
        <Button
          primary
          icon={agent.running ? Check : Play}
          disabled={waiting}
          onClick={() => agent.configure({ ...draft, enabled: true })}
        >
          {agent.running ? "Update agent" : "Start agent"}
        </Button>
      </div>
    </LocalDialog>
  );
}
