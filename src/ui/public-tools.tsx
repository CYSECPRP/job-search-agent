import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ClipboardCheck, FileSearch, Trash2, X } from "lucide-react";
import { z } from "zod";
import { evidenceLines, termsIn } from "../domain/evaluation.ts";
import type { Opening } from "../domain/public-jobs.ts";
import { Button, CheckField, dateLabel, Field, IconButton } from "./shared";

function LocalDialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className="public-dialog"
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
] as const;
const records = z.array(
  z.object({
    key: z.string().regex(/^[a-z]+-\d+$/),
    company: z.string().max(100),
    title: z.string().max(250),
    date: z.iso.date(),
    stage: z.enum(stages),
  }),
);
type Application = z.infer<typeof records>[number];
const recordKey = "rolelane:public:applications";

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
  if (!tracking) return null;
  const rows =
    tracking === "all"
      ? applications
      : applications.filter((item) => item.key === tracking.key);
  return (
    <LocalDialog title="Applications" close={() => track(undefined)}>
      <small>
        {state.temporary
          ? "Browser storage unavailable. This tab only."
          : "Stored in this browser only."}
      </small>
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
                  company: tracking.company,
                  title: tracking.title,
                  date,
                  stage: "Applied",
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
          {rows.map((item) => (
            <div className="stack compact divider" key={item.key}>
              <div className="row between">
                <div>
                  <strong>{item.title}</strong>
                  <br />
                  <small>
                    {item.company} / {dateLabel(item.date)}
                  </small>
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
                  update(
                    applications.map((saved) =>
                      saved.key === item.key ? { ...saved, stage } : saved,
                    ),
                  );
                }}
              >
                {stages.map((stage) => (
                  <option key={stage}>{stage}</option>
                ))}
              </select>
            </div>
          ))}
        </>
      )}
    </LocalDialog>
  );
}

async function extractSkills(file: File) {
  if (file.size > 4000000) throw new Error();
  let text: string;
  if (/\.pdf$/i.test(file.name)) {
    const { extractText } = await import("unpdf");
    const result = await extractText(new Uint8Array(await file.arrayBuffer()), {
      mergePages: true,
    });
    text = result.text;
  } else if (/\.(txt|tex|md)$/i.test(file.name)) {
    text = await file.text();
  } else throw new Error();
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
