import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CalendarDays,
  Check,
  ClipboardCheck,
  Download,
  FileSearch,
  Trash2,
  X,
} from "lucide-react";
import { z } from "zod";
import { evidenceLines, termsIn } from "../domain/evaluation.ts";
import {
  employers,
  openingSchema,
  type Opening,
} from "../domain/public-jobs.ts";
import { sourceFor, sourceUrl } from "../domain/public-sources.ts";
import {
  emptyWorkspace,
  followUp,
  iso,
  newJob,
  outcomes,
  type Job,
} from "../domain/workspace.ts";
import {
  Button,
  CheckField,
  dateLabel,
  Field,
  IconButton,
  Logo,
  saveBlob,
} from "./shared";

export function LocalDialog({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className={`public-dialog${wide ? " public-wide" : ""}`}
      ref={ref}
      aria-label={title}
      onCancel={close}
    >
      <div className="stack">
        <div className="row between">
          <h2>{title}</h2>
          <IconButton icon={X} label="Close dialog" onClick={close} />
        </div>
        {children}
      </div>
    </dialog>
  );
}

const stages = [
  "Applied",
  "Assessment",
  "Interview",
  "Offer",
  "Accepted",
  "Declined",
  "Rejected",
  "Withdrawn",
  "No response",
] as const;
const records = z.array(
  z.object({
    key: z.string().regex(/^[a-z]+-\d+$/),
    origin: openingSchema.shape.origin,
    company: z.string().max(100),
    title: z.string().max(250),
    date: z.iso.date(),
    stage: z.enum(stages),
    followDays: z.number().int().min(0).max(90).optional(),
    followUps: z.array(z.iso.datetime()).max(2).optional(),
  }),
);
type Application = z.infer<typeof records>[number];
const recordKey = "rolelane:public:applications";

function asHistory(item: Application) {
  const [slug, id] = item.key.split("-");
  const board = employers.find(
    (entry) => entry.slug === slug && entry.name === item.company,
  );
  const source = slug === "index" ? sourceFor(item.origin?.board) : undefined;
  const destination =
    source && item.origin && source.name === item.company
      ? sourceUrl(source, item.origin.id)
      : undefined;
  const at = `${item.date}T12:00:00.000Z`;
  const job = newJob({
    id: item.key,
    title: item.title,
    company: item.company,
    source: board
      ? "Greenhouse"
      : destination && source
        ? source.provider
        : "Manual",
    url: board?.url.replaceAll("{id}", id) ?? destination ?? "",
    added: at,
    published: "",
    location: "",
    mode: "Unspecified",
    type: "Unspecified",
    description: "",
    salary: "",
    deadline: "",
    questions: [],
  });
  job.stage = item.stage;
  job.events = [{ type: "stage", stage: "Applied", at, text: "Applied" }];
  for (const time of item.followUps ?? [])
    job.events.unshift({
      type: "followup",
      stage: "Applied",
      at: time,
      text: "Manual follow-up",
    });
  return job;
}

async function downloadHistory(
  items: Application[],
  format: "Career-Ops tracker" | "AI Job Search tracker",
) {
  const { exchange } = await import("../domain/exchange.ts");
  const workspace = emptyWorkspace();
  workspace.jobs = items.map(asHistory);
  const file = exchange(workspace, format);
  saveBlob(file.name, file.content);
}

async function downloadReminder(job: Job, due: number) {
  const { createEvent } = await import("ics");
  const time = new Date(Math.max(due, Date.now() + 60000));
  const result = createEvent({
    title: `Follow up: ${job.title} at ${job.company}`,
    start: [
      time.getUTCFullYear(),
      time.getUTCMonth() + 1,
      time.getUTCDate(),
      time.getUTCHours(),
      time.getUTCMinutes(),
    ],
    startInputType: "utc",
    startOutputType: "utc",
    duration: { minutes: 15 },
  });
  if (result.error || !result.value) throw new Error();
  saveBlob("rolelane-reminder.ics", result.value, "text/calendar");
}

export function useApplications() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [tracking, track] = useState<Opening | "all">();
  const [temporary, setTemporary] = useState(false);
  useEffect(() => {
    try {
      setApplications(
        records.parse(JSON.parse(localStorage.getItem(recordKey) ?? "[]")),
      );
    } catch {
      setTemporary(true);
    }
  }, []);
  const update = (entries: Application[]) => {
    setApplications(entries);
    try {
      localStorage.setItem(recordKey, JSON.stringify(entries));
    } catch {
      setTemporary(true);
    }
  };
  return { applications, tracking, track, temporary, update };
}

export function Tracker({
  state,
}: {
  state: ReturnType<typeof useApplications>;
}) {
  const { applications, track, tracking, update } = state;
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  const [date, setDate] = useState(today);
  const [confirmed, setConfirmed] = useState(false);
  const [filter, setFilter] = useState("All");
  const [reminder, setReminder] = useState(7);
  const [error, setError] = useState("");
  if (!tracking) return null;
  const rows =
    tracking === "all"
      ? applications
      : applications.filter((item) => item.key === tracking.key);
  const groups: Record<string, Application[]> = {
    All: rows,
    "Awaiting reply": rows.filter((item) => item.stage === "Applied"),
    Interviews: rows.filter((item) =>
      ["Assessment", "Interview"].includes(item.stage),
    ),
    Offers: rows.filter((item) => item.stage === "Offer"),
    Closed: rows.filter((item) => outcomes.includes(item.stage)),
  };
  const change = (item: Application, values: Partial<Application>) =>
    update(
      applications.map((saved) =>
        saved.key === item.key ? { ...saved, ...values } : saved,
      ),
    );
  const exportError = () =>
    setError("Download failed. Try again in this browser.");
  return (
    <LocalDialog
      title="Applications"
      wide={tracking === "all"}
      close={() => track(undefined)}
    >
      <small>
        {state.temporary
          ? "Browser storage unavailable. This tab only."
          : "Stored in this browser only."}
      </small>
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
      {tracking !== "all" && !rows.length ? (
        <>
          <div>
            <h3>{tracking.title}</h3>
            <p>{tracking.company}</p>
          </div>
          <Field label="Application date">
            <input
              type="date"
              max={today}
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>
          <Field label="Follow-up reminder">
            <select
              value={reminder}
              onChange={(event) => setReminder(Number(event.target.value))}
            >
              <option value={0}>Off</option>
              {[5, 7, 10, 14].map((days) => (
                <option key={days} value={days}>
                  After {days} days
                </option>
              ))}
            </select>
          </Field>
          <CheckField
            checked={confirmed}
            onChange={setConfirmed}
            label="I submitted this application and verified the result."
          />
          <Button
            primary
            icon={ClipboardCheck}
            disabled={!confirmed || !date || date > today}
            onClick={() => {
              update([
                {
                  key: tracking.key,
                  origin: tracking.origin,
                  company: tracking.company,
                  title: tracking.title,
                  date,
                  stage: "Applied",
                  followDays: reminder,
                },
                ...applications,
              ]);
              track("all");
            }}
          >
            Record application
          </Button>
        </>
      ) : (
        <>
          {!rows.length && <p>No applications recorded.</p>}
          {!!rows.length && tracking === "all" && (
            <>
              <div className="public-stage-groups">
                {Object.entries(groups).map(([name, group]) => (
                  <button
                    key={name}
                    aria-pressed={filter === name}
                    onClick={() => setFilter(name)}
                  >
                    <strong>{group.length}</strong>
                    <small>{name}</small>
                  </button>
                ))}
              </div>
              <div className="actions">
                <Button
                  icon={Download}
                  onClick={() =>
                    void downloadHistory(rows, "AI Job Search tracker").catch(
                      exportError,
                    )
                  }
                >
                  AI Job Search CSV
                </Button>
                <Button
                  icon={Download}
                  onClick={() =>
                    void downloadHistory(rows, "Career-Ops tracker").catch(
                      exportError,
                    )
                  }
                >
                  Career-Ops Markdown
                </Button>
              </div>
            </>
          )}
          {!!rows.length && !groups[filter].length && (
            <p>No applications in this stage.</p>
          )}
          {groups[filter].map((item) => {
            const job = asHistory(item);
            const due = followUp(job, item.followDays ?? 0);
            return (
              <div className="stack compact divider" key={item.key}>
                <div className="row between">
                  <div className="row">
                    <Logo company={item.company} />
                    <div>
                      <strong>{item.title}</strong>
                      <br />
                      <small>
                        {item.company} / {dateLabel(item.date)}
                      </small>
                    </div>
                  </div>
                  <IconButton
                    icon={Trash2}
                    label={`Remove ${item.company} record`}
                    onClick={() => {
                      update(
                        applications.filter((saved) => saved.key !== item.key),
                      );
                      track("all");
                    }}
                  />
                </div>
                <select
                  aria-label={`Status at ${item.company}`}
                  className="text-input"
                  value={item.stage}
                  onChange={(event) => {
                    const stage = z.enum(stages).parse(event.target.value);
                    change(item, { stage });
                  }}
                >
                  {stages.map((stage) => (
                    <option key={stage}>{stage}</option>
                  ))}
                </select>
                {due && (
                  <div className="actions">
                    <small>Follow-up {dateLabel(iso(due))}</small>
                    <IconButton
                      icon={CalendarDays}
                      label={`Calendar reminder for ${item.company}`}
                      onClick={() =>
                        void downloadReminder(job, due).catch(exportError)
                      }
                    />
                    {due <= Date.now() && (
                      <Button
                        icon={Check}
                        onClick={() =>
                          change(item, {
                            followUps: [...(item.followUps ?? []), iso()],
                          })
                        }
                      >
                        I followed up
                      </Button>
                    )}
                    <button
                      className="link"
                      onClick={() => change(item, { followDays: 0 })}
                    >
                      Stop reminders
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </LocalDialog>
  );
}

export async function resumeText(file: File) {
  if (file.size > 4000000) throw new Error();
  let text: string;
  if (/\.pdf$/i.test(file.name)) {
    const { extractText } = await import("unpdf");
    const result = await extractText(new Uint8Array(await file.arrayBuffer()));
    text = result.text.join("\n\n");
  } else if (/\.tex$/i.test(file.name)) {
    const { readOverleaf } = await import("../server/overleaf.ts");
    text = readOverleaf(await file.text());
  } else if (/\.(txt|md)$/i.test(file.name)) {
    text = await file.text();
  } else throw new Error();
  if (!text.trim()) throw new Error();
  return text.trim();
}

async function extractSkills(file: File) {
  const text = await resumeText(file);
  const skills = termsIn(evidenceLines(text.slice(0, 100000)).join("\n"));
  if (!skills.length) throw new Error();
  return skills;
}

export function SkillPicker({
  skills,
  apply,
}: {
  skills: string[];
  apply: (values: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const proposed = termsIn(evidenceLines(draft).join("\n"));
  const close = () => {
    setDraft("");
    setOpen(false);
    setError(false);
  };
  return (
    <>
      <Button
        icon={FileSearch}
        disabled={busy}
        onClick={() => {
          setDraft(skills.join(", "));
          setOpen(true);
        }}
      >
        {skills.length ? `My skills (${skills.length})` : "Match skills"}
      </Button>
      {open && (
        <LocalDialog title="Match my skills" close={close}>
          <small>
            Processed in this tab only. Your resume is not uploaded or saved.
          </small>
          <Field label="Resume (PDF, TeX, TXT or Markdown, up to 4 MB)">
            <input
              type="file"
              accept=".pdf,.txt,.tex,.md"
              disabled={busy}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                event.target.value = "";
                setError(false);
                setBusy(true);
                try {
                  setDraft((await extractSkills(file)).join(", "));
                } catch {
                  setError(true);
                } finally {
                  setBusy(false);
                }
              }}
            />
          </Field>
          {error && (
            <p className="warning" role="alert">
              No readable skills found. Enter skills below or use a searchable
              PDF.
            </p>
          )}
          <Field label="Skills to match">
            <textarea
              value={draft}
              rows={3}
              maxLength={4000}
              disabled={busy}
              placeholder="Python, React, Linux"
              onChange={(event) => setDraft(event.target.value)}
            />
          </Field>
          <div className="tag-set">
            {proposed.map((name) => (
              <span className="tag yes" key={name}>
                {name}
              </span>
            ))}
          </div>
          {draft.trim() && !proposed.length && (
            <small>No matching skill keywords.</small>
          )}
          <div className="actions end">
            <Button
              disabled={busy}
              onClick={() => {
                apply([]);
                close();
              }}
            >
              Clear skills
            </Button>
            <Button
              primary
              icon={Check}
              loading={busy}
              disabled={!proposed.length}
              onClick={() => {
                apply(proposed);
                close();
              }}
            >
              Match jobs
            </Button>
          </div>
        </LocalDialog>
      )}
    </>
  );
}
