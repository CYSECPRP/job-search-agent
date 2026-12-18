import { useEffect, useRef, useState } from "react";
import { GoogleOAuthProvider, useGoogleLogin } from "@react-oauth/google";
import { createEvent } from "ics";
import {
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  Mail,
  MessageSquareText,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { hasApplied, pending } from "../domain/application.ts";
import { coaching, replySuggestion } from "../domain/coach.ts";
import { inboxHeaders, type MailHint } from "../domain/reply.ts";
import { evaluate } from "../domain/evaluation.ts";
import {
  followUp,
  iso,
  outcomes,
  type Job,
  type Stage,
} from "../domain/workspace.ts";
import {
  Button,
  CheckField,
  Copy,
  dateLabel,
  Field,
  IconButton,
  Logo,
  Modal,
  saveBlob,
  useApp,
} from "./shared";

function Track({ job }: { job: Job }) {
  const { open, run, close, busy, notify } = useApp();
  const applied = hasApplied(job);
  const [stage, setStage] = useState<Stage | "Note">(
    applied ? "Note" : "Applied",
  );
  const [date, setDate] = useState(iso().slice(0, 10));
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [notSent, setNotSent] = useState(false);
  const options = outcomes.includes(job.stage)
    ? ["Note"]
    : applied
      ? ["Note", "Responded", "Assessment", "Interview", "Offer", ...outcomes]
      : ["Applied", "Note"];
  return (
    <Modal title="Application update">
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          const result = await run(
            stage === "Note"
              ? { action: "note", id: job.id, note }
              : {
                  action: "track",
                  id: job.id,
                  stage,
                  date,
                  note,
                  confirm: confirmed,
                },
          );
          if (!result) return;
          if (stage === "Interview") open("calendar", job.id);
          else {
            close();
            notify("Application history updated");
          }
        }}
      >
        <div className="row">
          <Logo company={job.company} />
          <div>
            <h3>{job.title}</h3>
            <small>
              {job.company} · {job.stage}
            </small>
          </div>
        </div>
        {pending(job) && (
          <div className="stack compact">
            <p className="warning">
              {job.submission?.state === "unknown"
                ? "Delivery outcome unknown."
                : "Gmail accepted this email, but employer receipt is not verified."}{" "}
              Check your sent mail before updating the tracker.
            </p>
            {job.submission?.state === "unknown" && (
              <>
                <CheckField
                  checked={notSent}
                  onChange={setNotSent}
                  label="I verified that the email was not sent."
                />
                <Button
                  disabled={!notSent || !!busy}
                  onClick={async () => {
                    if (
                      await run({
                        action: "reconcile",
                        id: job.id,
                        confirm: true,
                      })
                    )
                      close();
                  }}
                >
                  Record failed attempt
                </Button>
              </>
            )}
          </div>
        )}
        <Field label="Update">
          <select
            value={stage}
            onChange={(event) => setStage(event.target.value as Stage | "Note")}
          >
            {options.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
        {stage !== "Note" && (
          <Field label="Actual date">
            <input
              type="date"
              value={date}
              required
              max={iso().slice(0, 10)}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>
        )}
        <Field label="Notes or confirmation reference">
          <textarea
            rows={3}
            maxLength={5000}
            required={stage === "Note"}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        {stage === "Applied" && (
          <CheckField
            label={
              job.source === "Sample"
                ? "Record a simulated submission for this sample job."
                : `I submitted this application${job.kits.length ? " using the latest reviewed documents" : ""} and verified the result.`
            }
            checked={confirmed}
            onChange={setConfirmed}
          />
        )}
        <div className="actions end">
          <Button onClick={close}>Cancel</Button>
          <Button
            icon={Check}
            primary
            submit
            loading={!!busy}
            disabled={stage === "Applied" && !confirmed}
          >
            Save update
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function CalendarFile({
  job,
  time,
  title,
}: {
  job: Job;
  time: string;
  title: string;
}) {
  const { notify } = useApp();
  return (
    <Button
      icon={CalendarDays}
      onClick={() => {
        const when = new Date(time);
        const { error, value } = createEvent({
          title: `${title}: ${job.title} at ${job.company}`,
          start: [
            when.getUTCFullYear(),
            when.getUTCMonth() + 1,
            when.getUTCDate(),
            when.getUTCHours(),
            when.getUTCMinutes(),
          ],
          startInputType: "utc",
          startOutputType: "utc",
          duration: { minutes: 45 },
        });
        if (error || !value) notify("Calendar export failed.", true);
        else saveBlob("rolelane-reminder.ics", value, "text/calendar");
      }}
    >
      Calendar file
    </Button>
  );
}

function InterviewTime({ job }: { job: Job }) {
  const { run, busy, navigate } = useApp();
  const [date, setDate] = useState(
    job.interviewAt
      ? iso(
          Date.parse(job.interviewAt) -
            new Date(job.interviewAt).getTimezoneOffset() * 60000,
        ).slice(0, 16)
      : "",
  );
  return (
    <Modal title="Interview schedule">
      <div className="stack">
        <h3>
          {job.title} · {job.company}
        </h3>
        <Field
          label={`Local date and time (${Intl.DateTimeFormat().resolvedOptions().timeZone})`}
        >
          <input
            type="datetime-local"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>
        <div className="actions end">
          {date && <CalendarFile job={job} time={date} title="Interview" />}
          <Button
            primary
            icon={CalendarDays}
            loading={!!busy}
            disabled={!date}
            onClick={async () => {
              if (
                await run({
                  action: "interview",
                  id: job.id,
                  at: new Date(date).toISOString(),
                })
              )
                navigate("interviews", job.id);
            }}
          >
            Save interview
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function MailHeaders({
  job,
  select,
}: {
  job: Job;
  select: (hint: MailHint) => void;
}) {
  const { data, notify } = useApp();
  const [hints, setHints] = useState<MailHint[]>();
  const [pending, setPending] = useState(false);
  const check = useGoogleLogin({
    scope: "https://www.googleapis.com/auth/gmail.metadata",
    overrideScope: true,
    include_granted_scopes: false,
    hint: data.account,
    onSuccess: async (grant) => {
      setPending(true);
      try {
        setHints(await inboxHeaders(job, data.account, grant.access_token));
      } catch {
        notify(
          "Could not confirm headers for this account. Paste the reply below.",
          true,
        );
      } finally {
        setPending(false);
      }
    },
    onError: () => notify("Gmail metadata permission was not granted.", true),
  });
  return (
    <div className="stack compact">
      <small>
        Optional: check sender, date and subject of up to 20 recent inbox
        messages in this browser. No message bodies or AI analysis. Only a
        confirmed subject and date will be saved.
      </small>
      <Button icon={Mail} loading={pending} onClick={() => check()}>
        Check Gmail headers
      </Button>
      {hints && !hints.length && <small>No matching recent headers.</small>}
      {hints?.map((hint, index) => (
        <button key={index} className="task-row" onClick={() => select(hint)}>
          <span>
            {hint.date} · {hint.from}
          </span>
          <strong>{hint.subject}</strong>
          <ChevronRight size={16} />
        </button>
      ))}
    </div>
  );
}

function Reply({ job }: { job: Job }) {
  const { open, run, close, busy, data } = useApp();
  const [text, setText] = useState("");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState(iso().slice(0, 10));
  const suggestion = replySuggestion(text);
  return (
    <Modal title="Review employer reply">
      <div className="stack">
        <strong>
          {job.company} · {job.title}
        </strong>
        {!data.local &&
          process.env.NEXT_PUBLIC_GMAIL_METADATA_ENABLED === "1" &&
          process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && (
            <GoogleOAuthProvider
              clientId={process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID}
            >
              <MailHeaders
                job={job}
                select={(hint) => {
                  setText(hint.subject);
                  setReference(hint.subject);
                  setDate(hint.date);
                }}
              />
            </GoogleOAuthProvider>
          )}
        <Field label="Subject or reference">
          <input
            value={reference}
            onChange={(event) => setReference(event.target.value)}
          />
        </Field>
        <Field label="Reply date">
          <input
            type="date"
            value={date}
            max={iso().slice(0, 10)}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>
        <Field label="Reply text (local classification)">
          <textarea
            rows={6}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </Field>
        {text && (
          <p>
            {suggestion
              ? `Suggested stage: ${suggestion}`
              : "Unclear reply. Choose the next stage manually."}
          </p>
        )}
        <div className="actions end">
          <Button onClick={() => open("tracker", job.id)}>Manual update</Button>
          {suggestion && (
            <Button
              primary
              icon={Check}
              disabled={!!busy || !reference.trim()}
              onClick={async () => {
                if (
                  await run({
                    action: "track",
                    stage: suggestion,
                    id: job.id,
                    note: `Reply: ${reference}`,
                    date,
                    confirm: true,
                  })
                )
                  close();
              }}
            >
              Confirm {suggestion}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

function Outreach({ job }: { job: Job }) {
  const {
    data: { workspace },
    run,
    busy,
    close,
  } = useApp();
  const version = job.kits.find((kit) => kit.id === job.submittedKit);
  const advice = coaching(
    job,
    evaluate(
      job,
      {
        ...workspace.profile,
        cv: version?.docs[version.docs.attach] || workspace.profile.cv,
      },
      workspace.preferences,
    ),
    workspace.profile.name,
  );
  const [kind, setKind] = useState<keyof typeof advice.outreach>(
    job.stage === "Interview"
      ? "Thank you"
      : job.stage === "Offer"
        ? "Negotiation"
        : hasApplied(job)
          ? "Follow-up"
          : "Referral",
  );
  const [text, setText] = useState(advice.outreach[kind]);
  const [confirmed, setConfirmed] = useState(false);
  const due = followUp(job, workspace.preferences.followDays);
  return (
    <Modal title="Outreach drafts">
      <div className="stack">
        <strong>
          {job.title} · {job.company}
        </strong>
        <Field label="Draft type">
          <select
            value={kind}
            onChange={(event) => {
              const selected = event.target
                .value as keyof typeof advice.outreach;
              setKind(selected);
              setText(advice.outreach[selected]);
              setConfirmed(false);
            }}
          >
            {Object.keys(advice.outreach).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </Field>
        <Field label="Draft only">
          <textarea
            rows={9}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </Field>
        <div className="actions">
          <Copy text={text} />
          <a className="btn" href={`mailto:?body=${encodeURIComponent(text)}`}>
            <Mail size={16} />
            Open mail app
          </a>
        </div>
        {kind === "Follow-up" &&
          (due ? (
            <>
              <div className="row between">
                <span>Due {dateLabel(iso(due))}</span>
                <CalendarFile job={job} time={iso(due)} title="Follow up" />
              </div>
              {due <= Date.now() && (
                <>
                  <CheckField
                    checked={confirmed}
                    onChange={setConfirmed}
                    label="I sent this follow-up myself."
                  />
                  <Button
                    disabled={!confirmed || !!busy}
                    onClick={async () => {
                      if (await run({ action: "followup", id: job.id }))
                        close();
                    }}
                  >
                    Log follow-up
                  </Button>
                </>
              )}
            </>
          ) : (
            <p className="muted">No scheduled follow-ups for this stage.</p>
          ))}
      </div>
    </Modal>
  );
}

function Agent() {
  const { data, run, busy, jobId, dialog } = useApp();
  const { workspace } = data;
  const [id, setId] = useState(dialog?.id || jobId || "");
  const [prompt, setPrompt] = useState("");
  const [ai, setAi] = useState(false);
  const chat = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (chat.current) chat.current.scrollTop = chat.current.scrollHeight;
  }, [workspace.chat]);
  async function ask(text: string) {
    if (await run({ action: "chat", job: id || undefined, prompt: text, ai }))
      setPrompt("");
  }
  return (
    <Modal title="Ask agent">
      <div className="stack">
        <div className="row between">
          <div className="tag yes">
            <Sparkles size={15} />
            {ai ? "OpenAI" : "Local guidance"}
          </div>
          {workspace.chat.length > 0 && (
            <IconButton
              label="Clear chat history"
              disabled={!!busy}
              icon={Trash2}
              onClick={() => void run({ action: "clearChat" })}
            />
          )}
        </div>
        <Field label="Role context">
          <select value={id} onChange={(event) => setId(event.target.value)}>
            <option value="">All matches</option>
            {workspace.jobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.title} · {job.company}
              </option>
            ))}
          </select>
        </Field>
        {workspace.chat.length > 0 && (
          <div className="conversation" ref={chat}>
            {workspace.chat.map((turn, index) => (
              <div key={index}>
                <strong>{turn.prompt}</strong>
                <p>{turn.response}</p>
              </div>
            ))}
          </div>
        )}
        <div className="actions">
          {[
            "Rank my best matches",
            "Show skill gaps",
            "Interview prep",
            "Company research",
            "Follow-up draft",
          ].map((label) => (
            <button
              key={label}
              className="suggestion"
              disabled={!!busy}
              onClick={() => void ask(label)}
            >
              {label}
              <ChevronRight size={13} />
            </button>
          ))}
        </div>
        {data.ai && (
          <CheckField
            label={`Use OpenAI with resume excerpts, selected posting and recent chat (${data.limit - data.used} calls left)`}
            disabled={data.used >= data.limit}
            checked={ai}
            onChange={setAi}
          />
        )}
        <form
          className="row"
          onSubmit={(event) => {
            event.preventDefault();
            void ask(prompt);
          }}
        >
          <input
            aria-label="Ask a question"
            className="text-input"
            maxLength={5000}
            placeholder={
              ai
                ? "Ask about this role"
                : "Fit, skills, follow-up or interview prep"
            }
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
          />
          <Button
            icon={Send}
            primary
            submit
            loading={!!busy}
            disabled={!prompt.trim()}
          >
            Ask
          </Button>
        </form>
      </div>
    </Modal>
  );
}

export function JobActions({ job }: { job: Job }) {
  const { open, navigate } = useApp();
  return (
    <div className="actions">
      <Button icon={ClipboardCheck} onClick={() => open("tracker", job.id)}>
        Update
      </Button>
      {job.kits.length > 0 && (
        <Button onClick={() => open("kit", job.id)}>Kit</Button>
      )}
      <IconButton
        icon={Plus}
        label="Add a note"
        onClick={() => open("tracker", job.id)}
      />
      <IconButton
        icon={Mail}
        label="Outreach drafts"
        onClick={() => open("outreach", job.id)}
      />
      {hasApplied(job) && !outcomes.includes(job.stage) && (
        <IconButton
          icon={MessageSquareText}
          label="Review employer reply"
          onClick={() => open("reply", job.id)}
        />
      )}
      <IconButton
        icon={ExternalLink}
        label="View application timeline"
        onClick={() => navigate("tracker", job.id, "Activity")}
      />
    </div>
  );
}

export function FollowDialogs() {
  const { data, dialog } = useApp();
  if (dialog?.kind === "agent") return <Agent />;
  const job = data.workspace.jobs.find((item) => item.id === dialog?.id);
  if (!job) return null;
  if (dialog?.kind === "tracker") return <Track job={job} />;
  if (dialog?.kind === "calendar") return <InterviewTime job={job} />;
  if (dialog?.kind === "outreach") return <Outreach job={job} />;
  if (dialog?.kind === "reply") return <Reply job={job} />;
  return null;
}
