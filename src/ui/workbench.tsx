import { useState } from "react";
import { Evidence } from "./evidence";
import { Templates } from "./templates";
import { PayResearch } from "./compensation";
import { SourceStudio, ToolIndex } from "./toolbox";
import { exchange, formatsForExchange } from "../domain/exchange.ts";
import { GoogleOAuthProvider, useGoogleLogin } from "@react-oauth/google";
import {
  ArrowUpRight,
  Download,
  Check,
  FileUp,
  Filter,
  Inbox,
  Mail,
  Plus,
  Settings2,
} from "lucide-react";
import { hasApplied, pending } from "../domain/application.ts";
import { evaluate } from "../domain/evaluation.ts";
import { day, iso } from "../domain/workspace.ts";
import type { Review } from "../domain/inbox.ts";
import {
  Button,
  CheckField,
  Empty,
  Field,
  FitLabel,
  IconButton,
  saveBlob,
  Select,
  useApp,
} from "./shared";

function GmailReview({ review }: { review: (result: Review) => void }) {
  const { data, notify } = useApp();
  const [since, setSince] = useState(iso(Date.now() - 30 * day).slice(0, 10));
  const [reading, setReading] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const check = useGoogleLogin({
    scope: "https://www.googleapis.com/auth/gmail.readonly",
    overrideScope: true,
    include_granted_scopes: false,
    hint: data.account,
    onError: () => notify("Read access was not granted.", true),
    onSuccess: async (grant) => {
      setReading(true);
      try {
        const { reviewMail, gmailMessages } =
          await import("../domain/inbox.ts");
        const { inputs, partial } = await gmailMessages(
          data.account,
          grant.access_token,
          since,
        );
        review(await reviewMail(data.workspace, inputs));
        if (partial)
          notify(
            "Showing the 25 most recent matching messages. Earlier mail was not read.",
          );
      } catch {
        notify(
          "Could not verify this mailbox. Review a saved message instead.",
          true,
        );
      } finally {
        setReading(false);
        setAgreed(false);
      }
    },
  });
  return (
    <div className="stack compact divider">
      <Field label="Gmail since">
        <input
          type="date"
          value={since}
          onChange={(event) => setSince(event.target.value)}
          max={iso().slice(0, 10)}
        />
      </Field>
      <CheckField
        label="Allow this browser to read up to 25 matching messages, including bodies, for this review. No AI or attachment downloads."
        checked={agreed}
        onChange={setAgreed}
      />
      <Button
        icon={Mail}
        disabled={!since || !agreed}
        loading={reading}
        onClick={() => check()}
      >
        Review Gmail replies
      </Button>
    </div>
  );
}

function Imports({ mail }: { mail: boolean }) {
  const [format, setFormat] = useState<(typeof formatsForExchange)[number]>(
    "Career-Ops pipeline",
  );
  const { data, run, busy, notify, open } = useApp();
  const [review, setReview] = useState<Review>();
  const [selected, setSelected] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [reading, setReading] = useState(false);
  const reset = (result: Review) => {
    setSelected([]);
    setReview(result);
    setInput("");
  };
  const toggle = (key: string) =>
    setSelected((items) =>
      items.includes(key)
        ? items.filter((item) => item !== key)
        : [...items, key],
    );
  const inspect = async (files?: File[]) => {
    setReading(true);
    try {
      if (
        files &&
        (files.length > 100 ||
          files.reduce((total, file) => total + file.size, 0) > 8000000)
      )
        throw new Error();
      const texts = files
        ? await Promise.all(files.map((file) => file.text()))
        : [input];
      const { pipelineRows, reviewMail } = await import("../domain/inbox.ts");
      if (mail) reset(await reviewMail(data.workspace, texts));
      else {
        const rows = texts.flatMap(pipelineRows);
        reset({
          leads: [...new Map(rows.map((row) => [row.url, row])).values()],
          changes: [],
          unmatched: [],
        });
      }
    } catch {
      notify(
        "Check the file type and size. Choose up to 100 messages or a smaller pipeline export.",
        true,
      );
    } finally {
      setReading(false);
    }
  };
  const leads =
    review?.leads.filter((lead) => selected.includes(lead.url)) ?? [];
  const changes =
    review?.changes.filter((item) => selected.includes(item.key)) ?? [];
  const large = JSON.stringify(leads).length > 350000;
  return (
    <div className="stack">
      <div className="row between">
        <h2>{mail ? "LinkedIn alerts and replies" : "Pipeline intake"}</h2>
        {!mail && (
          <Button icon={Plus} onClick={() => open("add")}>
            Add job
          </Button>
        )}
      </div>
      {!mail && (
        <div className="actions">
          <Select
            options={formatsForExchange}
            value={format}
            onChange={(value) => setFormat(value as typeof format)}
            label="Exchange format"
          />
          <Button
            icon={Download}
            onClick={() => {
              const output = exchange(data.workspace, format);
              saveBlob(output.name, output.content);
            }}
          >
            Export private file
          </Button>
        </div>
      )}
      <label className="upload-area">
        <FileUp size={22} />
        <span>
          <strong>{mail ? "Saved messages" : "Job listings"}</strong>
          <small>
            {mail
              ? "EML, MBOX or TXT / browser only"
              : "CSV, TSV, JSON, NDJSON, Markdown or HTTPS links"}
          </small>
        </span>
        <input
          type="file"
          multiple
          aria-label={mail ? "Open saved messages" : "Open pipeline file"}
          accept={mail ? ".eml,.mbox,.txt" : ".csv,.tsv,.json,.ndjson,.md,.txt"}
          disabled={reading}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            if (files.length) void inspect(files);
          }}
        />
      </label>
      <Field
        label={
          mail ? "Email or LinkedIn alert text" : "Pipeline rows or job URLs"
        }
      >
        <textarea
          value={input}
          rows={4}
          maxLength={250000}
          onChange={(event) => setInput(event.target.value)}
        />
      </Field>
      <div className="actions">
        <Button
          icon={Inbox}
          primary
          loading={reading}
          disabled={!input.trim()}
          onClick={() => void inspect()}
        >
          Preview import
        </Button>
        {!mail && (
          <Button icon={FileUp} onClick={() => open("history")}>
            Application history
          </Button>
        )}
      </div>
      {mail &&
        !data.local &&
        process.env.NEXT_PUBLIC_GMAIL_REVIEW_ENABLED === "1" &&
        process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && (
          <GoogleOAuthProvider
            clientId={process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID}
          >
            <GmailReview review={reset} />
          </GoogleOAuthProvider>
        )}
      {review && (
        <>
          <div className="row between divider">
            <h3>Review queue</h3>
            <small>{selected.length} selected</small>
          </div>
          {!review.leads.length && !review.changes.length && (
            <p className="muted">
              No new job links or unambiguous status updates.
            </p>
          )}
          {!!review.leads.length && (
            <>
              <div className="actions">
                <Button
                  onClick={() =>
                    setSelected(
                      review.leads.slice(0, 100).map((item) => item.url),
                    )
                  }
                >
                  Select first {Math.min(100, review.leads.length)}
                </Button>
                <Button onClick={() => setSelected([])}>Clear</Button>
              </div>
              <div className="data-list import-list">
                {review.leads.map((lead) => (
                  <div className="data-row" key={lead.url}>
                    <div>
                      <CheckField
                        label={`${lead.title} / ${lead.company}`}
                        checked={selected.includes(lead.url)}
                        onChange={() => toggle(lead.url)}
                      />
                      <small>
                        {lead.url} /{" "}
                        {lead.description ? "Full JD" : "JD required"}
                      </small>
                      {lead.description && (
                        <details>
                          <summary>Job description</summary>
                          <p>{lead.description}</p>
                        </details>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {large && (
                <p className="warning">Choose fewer rows for this batch.</p>
              )}
              <Button
                icon={Plus}
                disabled={
                  !!busy || large || !leads.length || leads.length > 100
                }
                onClick={async () => {
                  if (await run({ action: "leads", leads, confirm: true }))
                    reset({
                      ...review,
                      leads: review.leads.filter(
                        (lead) => !selected.includes(lead.url),
                      ),
                    });
                }}
              >
                Import selected jobs ({leads.length})
              </Button>
            </>
          )}
          {!!review.changes.length && (
            <>
              <div className="data-list">
                {review.changes.map((item) => {
                  const job = data.workspace.jobs.find(
                    (row) => row.id === item.id,
                  );
                  return (
                    <div className="data-row" key={item.key}>
                      <div>
                        <CheckField
                          checked={selected.includes(item.key)}
                          onChange={() => toggle(item.key)}
                          label={`${job?.company} / ${job?.title} / ${job?.stage} to ${item.stage}`}
                        />
                        <small>{item.subject}</small>
                      </div>
                      <input
                        className="text-input narrow"
                        aria-label="Confirmed event date"
                        type="date"
                        max={iso().slice(0, 10)}
                        value={item.date}
                        onChange={(event) =>
                          setReview({
                            ...review,
                            changes: review.changes.map((change) =>
                              change.key === item.key
                                ? { ...item, date: event.target.value }
                                : change,
                            ),
                          })
                        }
                      />
                    </div>
                  );
                })}
              </div>
              <Button
                icon={Check}
                disabled={!!busy || !changes.length || changes.length > 50}
                onClick={async () => {
                  if (
                    await run({ action: "mailReview", changes, confirm: true })
                  )
                    reset({
                      ...review,
                      changes: review.changes.filter(
                        (item) => !selected.includes(item.key),
                      ),
                    });
                }}
              >
                Confirm tracker updates ({changes.length})
              </Button>
            </>
          )}
          {!!review.unmatched.length && (
            <details>
              <summary>Manual review ({review.unmatched.length})</summary>
              {review.unmatched.map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </details>
          )}
          <Button
            onClick={() => {
              setSelected([]);
              setReview(undefined);
            }}
          >
            Discard preview
          </Button>
        </>
      )}
    </div>
  );
}

function Triage() {
  const {
    data: { workspace },
    run,
    navigate,
    busy,
  } = useApp();
  const [hidden, setHidden] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [minimum, setMinimum] = useState(0);
  const rows = workspace.jobs
    .filter(
      (job) =>
        !job.kits.length &&
        !hasApplied(job) &&
        !pending(job) &&
        (job.stage === "Hidden") === hidden,
    )
    .map((job) => ({
      job,
      fit: evaluate(job, workspace.profile, workspace.preferences),
    }))
    .filter((item) => item.fit.score >= minimum)
    .sort((left, right) => right.fit.score - left.fit.score);
  const chosen = rows
    .filter((item) => selected.includes(item.job.id))
    .map((item) => item.job.id);
  const actions = hidden
    ? (["Restore"] as const)
    : (["Save", "Hide", "Prepare"] as const);
  return (
    <div className="stack">
      <div className="row between">
        <h2>Batch triage</h2>
        <CheckField
          label="Hidden"
          checked={hidden}
          onChange={(value) => {
            setHidden(value);
            setSelected([]);
          }}
        />
      </div>
      <Field label={`Minimum fit: ${minimum}%`}>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={minimum}
          onChange={(event) => setMinimum(Number(event.target.value))}
        />
      </Field>
      <div className="actions">
        <Button
          icon={Filter}
          onClick={() =>
            setSelected(
              chosen.length ? [] : rows.slice(0, 100).map((row) => row.job.id),
            )
          }
        >
          {chosen.length
            ? "Clear selection"
            : `Select ${Math.min(rows.length, 100)}`}
        </Button>
        {actions.map((operation) => (
          <Button
            key={operation}
            primary={operation === "Prepare"}
            disabled={!!busy || !chosen.length || chosen.length > 100}
            onClick={async () => {
              if (await run({ action: "triage", operation, ids: chosen }))
                setSelected([]);
            }}
          >
            {operation}
          </Button>
        ))}
        <small>{chosen.length} selected</small>
      </div>
      {rows.length ? (
        <div className="data-list">
          {rows.map(({ job, fit }) => (
            <div className="data-row" key={job.id}>
              <div>
                <CheckField
                  label={`${job.company} / ${job.title}`}
                  checked={selected.includes(job.id)}
                  onChange={(checked) =>
                    setSelected((items) =>
                      checked
                        ? [...items, job.id]
                        : items.filter((id) => id !== job.id),
                    )
                  }
                />
                <small>
                  {job.automation?.reason ||
                    fit.conflicts[0] ||
                    fit.flags[0] ||
                    job.location}{" "}
                  / {job.source}
                </small>
              </div>
              <div className="row">
                <FitLabel score={fit.score} />
                {!hidden && (
                  <IconButton
                    label={`Open ${job.title}`}
                    icon={ArrowUpRight}
                    onClick={() => navigate("matches", job.id)}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Empty icon={Inbox} title="No unprepared listings in this selection" />
      )}
    </div>
  );
}

const pages = {
  triage: "Triage",
  imports: "Import jobs",
  mail: "Mail review",
  evidence: "Evidence",
  templates: "Templates",
  pay: "Pay research",
  sources: "Portal studio",
  index: "Tool index",
};
export function Workbench() {
  const { jobId, navigate, open } = useApp();
  const active = Object.hasOwn(pages, jobId) ? jobId : "triage";
  return (
    <section className="workspace-page stack readable workbench">
      <div className="page-title">
        <h1>Workbench</h1>
        <Button icon={Settings2} onClick={() => open("preferences")}>
          Search preferences
        </Button>
      </div>
      <div className="tabs" aria-label="Workbench views">
        {Object.entries(pages).map(([id, label]) => (
          <button
            key={id}
            aria-pressed={active === id}
            onClick={() => navigate("tools", id)}
          >
            {label}
          </button>
        ))}
      </div>
      {active === "index" ? (
        <ToolIndex />
      ) : active === "sources" ? (
        <SourceStudio />
      ) : active === "pay" ? (
        <PayResearch />
      ) : active === "templates" ? (
        <Templates />
      ) : active === "evidence" ? (
        <Evidence />
      ) : active === "triage" ? (
        <Triage />
      ) : (
        <Imports key={active} mail={active === "mail"} />
      )}
    </section>
  );
}
