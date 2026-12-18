import { useEffect, useEffectEvent, useState } from "react";
import { GoogleOAuthProvider, useGoogleLogin } from "@react-oauth/google";
import {
  Check,
  CheckCheck,
  CircleAlert,
  CircleCheck,
  Download,
  ExternalLink,
  FileText,
  Mail,
  Plus,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { diffLines } from "diff";
import {
  answerHistory,
  countAnswer,
  hasApplied,
  pending,
  preflight,
  staleKit,
} from "../domain/application.ts";
import { evaluate, sensitive } from "../domain/evaluation.ts";
import {
  formats,
  styles,
  type DocumentKind,
  type Documents,
  type Job,
  type Kit,
  type Question,
} from "../domain/workspace.ts";
import type { Preview } from "../domain/commands.ts";
import { FormHandoff } from "./connections";
import {
  Button,
  CheckField,
  Copy,
  dateLabel,
  EmployerContext,
  Field,
  FitLabel,
  IconButton,
  Logo,
  Modal,
  Select,
  useApp,
} from "./shared";

function Draft({ job }: { job: Job }) {
  const { data, dialog, open, run, busy } = useApp();
  const { workspace } = data;
  const fit = evaluate(job, workspace.profile, workspace.preferences);
  const [ai, setAi] = useState(false);
  const [angle, setAngle] = useState<{
    why: string;
    problem: string;
    approach: string;
    tone: "Standard" | "Formal" | "Conversational";
  }>({ why: "", problem: "", approach: "", tone: "Standard" });
  const allowed = !fit.flags.length && !fit.conflicts.length;
  return (
    <Modal title="Tailor application">
      <div className="stack">
        <div className="row">
          <Logo company={job.company} />
          <div>
            <h3>{job.title}</h3>
            <small>{job.company}</small>
          </div>
        </div>
        <div className="row">
          <FitLabel score={fit.score} />
          <span className="muted">{fit.matched.length} matching skills</span>
        </div>
        {[...fit.flags, ...fit.conflicts, ...fit.checks].map((reason) => (
          <p key={reason} className="warning">
            {reason}
          </p>
        ))}
        <div className="tag-set">
          {fit.matched.map((item) => (
            <span className="tag yes" key={item.skill}>
              <Check size={13} />
              {item.skill}
            </span>
          ))}
        </div>
        {!!fit.gaps.length && (
          <p>
            Missing evidence: {fit.gaps.map((item) => item.skill).join(", ")}
          </p>
        )}
        <EmployerContext job={job} />
        <details open={dialog?.start === "cover"}>
          <summary>Cover letter angle</summary>
          <div className="stack compact py-3">
            {(["why", "problem", "approach"] as const).map((field) => (
              <Field
                key={field}
                label={
                  field === "why"
                    ? "Why this role?"
                    : field === "problem"
                      ? "What problem interests you?"
                      : "How would you approach it?"
                }
              >
                <textarea
                  rows={2}
                  maxLength={500}
                  value={angle[field]}
                  onChange={(event) =>
                    setAngle({ ...angle, [field]: event.target.value })
                  }
                />
              </Field>
            ))}
            <Select
              label="Cover letter tone"
              value={angle.tone}
              options={["Standard", "Formal", "Conversational"]}
              onChange={(value) =>
                setAngle({ ...angle, tone: value as typeof angle.tone })
              }
            />
          </div>
        </details>
        <div className="stack compact">
          <h3>Application kit</h3>
          <p className="muted">
            Resume, CV, cover letter, email and form answers ·{" "}
            {workspace.profile.layout === "letter-v1"
              ? "Overleaf Letter"
              : workspace.preferences.style}{" "}
            style
          </p>
        </div>
        {data.ai && !job.viaTelegram && job.source !== "Telegram" ? (
          <>
            <CheckField
              label={`AI draft, independent review and revision (3 calls, ${data.limit - data.used} remaining)`}
              checked={ai}
              disabled={data.limit - data.used < 3}
              onChange={setAi}
            />
            {ai && (
              <p className="muted">
                Selected resume excerpts, writing preferences, recent company
                excerpts and the posting will be sent to {data.aiProvider}.
                Check the final claims before use.
              </p>
            )}
          </>
        ) : (
          <p className="muted">
            Local tailoring uses your confirmed resume text.
          </p>
        )}
        {workspace.profile.confirmed ? (
          <Button
            primary
            icon={Sparkles}
            disabled={!allowed || !!busy}
            loading={busy === "draft"}
            onClick={async () => {
              if (await run({ action: "draft", id: job.id, ai, angle }))
                open("kit", job.id, dialog?.start);
            }}
          >
            {busy === "draft"
              ? "Preparing and checking PDFs"
              : "Generate application kit"}
          </Button>
        ) : (
          <Button primary onClick={() => open("profile")}>
            Confirm your profile
          </Button>
        )}
      </div>
    </Modal>
  );
}

function SubmittedAnswers({
  job,
  question,
  select,
}: {
  job: Job;
  question: Question;
  select: (answer: string) => void;
}) {
  const { data } = useApp();
  const choices = answerHistory(data.workspace, job, question);
  if (!choices.length) return null;
  return (
    <details>
      <summary>Previously submitted answers ({choices.length})</summary>
      {choices.map((item, index) => (
        <div key={index} className="stack compact py-3">
          <small>
            {item.company} / {item.title} / Kit from {dateLabel(item.created)}
          </small>
          <p className="note">{item.answer}</p>
          <Button icon={Plus} onClick={() => select(item.answer)}>
            Use answer
          </Button>
        </div>
      ))}
    </details>
  );
}

function Questions({
  docs,
  job,
  change,
  disabled,
}: {
  docs: Documents;
  job: Job;
  change: (value: Partial<Documents>) => void;
  disabled: boolean;
}) {
  const required = (field: Question) =>
    job.questions.find((item) => item.prompt === field.prompt && item.required);
  const update = (index: number, values: Partial<Question>) =>
    change({
      questions: docs.questions.map((field, position) =>
        position === index ? { ...field, ...values } : field,
      ),
    });
  return (
    <div className="stack">
      {docs.questions.map((question, index) => (
        <section key={index} className="stack compact question">
          <div className="row between">
            <strong>Question {index + 1}</strong>
            <IconButton
              icon={Trash2}
              label="Remove question"
              disabled={disabled || !!required(question)}
              onClick={() =>
                change({
                  questions: docs.questions.filter(
                    (_item, position) => position !== index,
                  ),
                })
              }
            />
          </div>
          <Field label="Prompt">
            <input
              value={question.prompt}
              maxLength={250}
              disabled={disabled || !!required(question)}
              onChange={(event) =>
                update(index, { prompt: event.target.value })
              }
            />
          </Field>
          {sensitive(question.prompt) && (
            <p className="warning">
              Personal answer required. Check your eligibility, consent or
              disclosure directly with the employer.
            </p>
          )}
          <Field label="Answer">
            <textarea
              rows={3}
              value={question.answer}
              disabled={disabled}
              onChange={(event) =>
                update(index, { answer: event.target.value })
              }
            />
          </Field>
          {!disabled && !question.answer && (
            <SubmittedAnswers
              job={job}
              question={question}
              select={(answer) => update(index, { answer })}
            />
          )}
          <div className="form-grid">
            <Field label="Limit (0 = unknown)">
              <input
                type="number"
                min={0}
                max={10000}
                value={question.limit}
                disabled={disabled || !!required(question)?.limit}
                onChange={(event) =>
                  update(index, { limit: Number(event.target.value) })
                }
              />
            </Field>
            <Field label="Unit">
              <select
                disabled={disabled || !!required(question)?.limit}
                value={question.unit}
                onChange={(event) =>
                  update(index, {
                    unit: event.target.value as Question["unit"],
                  })
                }
              >
                <option>characters</option>
                <option>words</option>
              </select>
            </Field>
          </div>
          <div className="row between">
            <CheckField
              label="Required"
              checked={question.required}
              disabled={disabled || !!required(question)}
              onChange={(isRequired) => update(index, { required: isRequired })}
            />
            <small
              className={
                question.limit && countAnswer(question) > question.limit
                  ? "warning"
                  : ""
              }
            >
              {countAnswer(question)} / {question.limit || "unknown"}{" "}
              {question.unit}
            </small>
          </div>
          {!!question.answer && <Copy text={question.answer} />}
        </section>
      ))}
      {!disabled && (
        <Button
          icon={Plus}
          disabled={docs.questions.length >= 30}
          onClick={() =>
            change({
              questions: [
                ...docs.questions,
                {
                  prompt: "",
                  required: false,
                  answer: "",
                  unit: "characters",
                  limit: 0,
                },
              ],
            })
          }
        >
          Add question
        </Button>
      )}
    </div>
  );
}

function Report({ kit, kind }: { kit: Kit; kind: DocumentKind }) {
  const report = kit.audit[kind];
  return (
    <div className="stack compact">
      <div className="row between">
        <h3>PDF checks</h3>
        <small>
          {report.pages} {report.pages === 1 ? "page" : "pages"}
        </small>
      </div>
      {report.checks.map((check) => (
        <div
          className={`row audit-check${check.pass ? "" : " fail"}`}
          key={check.label}
        >
          {check.pass ? (
            <CircleCheck size={15} aria-label="Passed" />
          ) : (
            <CircleAlert size={15} aria-label="Failed" />
          )}
          {check.label}
        </div>
      ))}
      {kind !== "Cover letter" && (
        <>
          <strong>Keyword coverage</strong>
          <p className="muted">
            {report.covered.length} of{" "}
            {report.covered.length + report.missing.length} exact terms
            supported by your profile
          </p>
          <div className="tag-set">
            {report.covered.map((keyword) => (
              <span className="tag yes" key={keyword}>
                {keyword}
              </span>
            ))}
          </div>
          {report.missing.length > 0 && (
            <small>Missing: {report.missing.join(", ")}</small>
          )}
          {!!report.unsupportedTerms?.length && (
            <small>
              Present without evidence, not counted:{" "}
              {report.unsupportedTerms.join(", ")}
            </small>
          )}
        </>
      )}
    </div>
  );
}

const extra = ["Form answers", "Email", "Review"] as const;
type Section = DocumentKind | (typeof extra)[number];
type ExportType = "pdf" | "docx" | "md" | "tex" | "txt";

function PdfPages({
  id,
  kind,
  version,
}: {
  id: string;
  kind: DocumentKind;
  version: string;
}) {
  const { previewFile } = useApp();
  const [pages, setPages] = useState<string[]>();
  const [error, setError] = useState(false);
  const [zoom, setZoom] = useState(false);
  const render = useEffectEvent(async (signal: AbortSignal) => {
    const [bytes, { getDocumentProxy, renderPageAsImage }] = await Promise.all([
      previewFile({ action: "file", id, version, kind, format: "pdf" }, signal),
      import("unpdf"),
    ]);
    const source = await getDocumentProxy(new Uint8Array(bytes));
    try {
      const images: string[] = [];
      for (let page = 1; page <= Math.min(4, source.numPages); page++) {
        if (signal.aborted) return;
        images.push(
          await renderPageAsImage(source, page, {
            width: 1050,
            toDataURL: true,
          }),
        );
      }
      if (!signal.aborted) setPages(images);
    } finally {
      await source.loadingTask.destroy();
    }
  });
  useEffect(() => {
    const abort = new AbortController();
    void render(abort.signal).catch(() => {
      if (!abort.signal.aborted) setError(true);
    });
    return () => abort.abort();
  }, []);
  if (error)
    return (
      <p className="warning">
        Preview unavailable. Download and inspect the PDF before review.
      </p>
    );
  if (!pages) return <p role="status">Rendering PDF...</p>;
  return (
    <div className="pdf-view">
      {pages.map((page, index) => (
        <button
          type="button"
          title={zoom ? "Fit page" : "Zoom in"}
          className={zoom ? "zoom" : ""}
          key={index}
          onClick={() => setZoom(!zoom)}
        >
          <img alt={`${kind} page ${index + 1}`} src={page} />
        </button>
      ))}
    </div>
  );
}

function KitEditor({ job }: { job: Job }) {
  const { data, dialog, run, busy, open } = useApp();
  const start = dialog?.start;
  const [index, setIndex] = useState(0);
  const kit = job.kits[index] ?? job.kits[0];
  const [section, setSection] = useState<Section>(
    start === "forms"
      ? "Form answers"
      : start === "cover"
        ? "Cover letter"
        : start === "message"
          ? "Email"
          : "Resume",
  );
  const [format, setFormat] = useState<ExportType>(
    start === "tex" ? "tex" : start === "text" ? "txt" : "pdf",
  );
  const [draft, setDraft] = useState<Documents | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [mode, setMode] = useState(
    start === "pdf"
      ? "PDF preview"
      : start === "ats"
        ? "Extracted text"
        : "Document",
  );
  const docs = draft ?? kit.docs;
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(kit.docs);
  const locked = index > 0 || pending(job) || !!busy;
  const applied = hasApplied(job);
  const canMail =
    data.gmail &&
    data.addresses.includes(job.id) &&
    !preflight(data.workspace, job, kit).length;
  const change = (values: Partial<Documents>) => {
    setDraft({ ...docs, ...values });
    setConfirmed(false);
  };
  const kind = formats.find((item) => item === section);
  const stale = staleKit(data.workspace, job, kit);
  return (
    <Modal title="Application kit" wide className="kit-dialog">
      <div className="stack">
        <div className="row between">
          <div className="row">
            <Logo company={job.company} />
            <div>
              <strong>{job.title}</strong>
              <br />
              <small>
                {job.company} · {kit.engine} · {job.stage}
              </small>
            </div>
          </div>
          <select
            className="version"
            aria-label="Kit version"
            disabled={dirty}
            value={index}
            onChange={(event) => {
              setIndex(Number(event.target.value));
              setDraft(null);
              setConfirmed(false);
            }}
          >
            {job.kits.map((version, position) => (
              <option value={position} key={version.id}>
                v{job.kits.length - position} · {dateLabel(version.created)}
                {version.id === job.submittedKit ? " · submitted" : ""}
              </option>
            ))}
          </select>
        </div>
        {kit.letter && (
          <div
            className={
              kit.letter.engine === "Letter preview" ? "warning" : "row"
            }
          >
            {kit.letter.engine === "Letter preview"
              ? "Letter preview only. Native pdfLaTeX verification unavailable."
              : "Overleaf Letter / pdfLaTeX"}
            <small> / SHA-256 {kit.letter.digest.slice(0, 12)}</small>
          </div>
        )}
        {stale && (
          <p className="warning">
            The posting or profile changed. Regenerate this application before
            review.
          </p>
        )}
        <div className="tabs kit-tabs">
          {[...formats, ...extra].map((item) => (
            <button
              aria-pressed={section === item}
              key={item}
              onClick={() => {
                setSection(item);
                setMode("Document");
              }}
            >
              {item}
            </button>
          ))}
        </div>
        {kind && (
          <div className="kit-grid">
            <div className="stack compact">
              <div className="actions between">
                <Select
                  label="Document view"
                  value={mode}
                  options={[
                    "Document",
                    "PDF preview",
                    "Extracted text",
                    ...(job.kits[index + 1] ? ["Changes"] : []),
                  ]}
                  onChange={setMode}
                />
                <div className="actions compact">
                  <Select
                    value={format}
                    options={["pdf", "docx", "md", "tex", "txt"]}
                    label="Export format"
                    onChange={(value) => setFormat(value as ExportType)}
                  />
                  <IconButton
                    icon={Download}
                    label={`Download ${kind} as ${format}`}
                    disabled={dirty || !!busy}
                    onClick={() =>
                      void run({
                        action: "file",
                        kind,
                        format,
                        id: job.id,
                        version: kit.id,
                      })
                    }
                  />
                </div>
              </div>
              {mode === "Document" && (
                <Field label={locked ? "Saved text" : "Editable text"}>
                  <textarea
                    className="paper"
                    rows={13}
                    value={docs[kind]}
                    readOnly={locked}
                    onChange={(event) => change({ [kind]: event.target.value })}
                  />
                </Field>
              )}
              {mode === "PDF preview" &&
                (dirty ? (
                  <p>Save a version before previewing.</p>
                ) : (
                  <PdfPages
                    key={kit.id + kind}
                    id={job.id}
                    kind={kind}
                    version={kit.id}
                  />
                ))}
              {mode === "Extracted text" && (
                <div className="paper changes">{kit.audit[kind].text}</div>
              )}
              {mode === "Changes" && (
                <div className="paper changes">
                  {diffLines(
                    job.kits[index + 1]?.docs[kind] || "",
                    docs[kind],
                  ).map((part, position) => (
                    <span
                      key={position}
                      className={
                        part.added ? "added" : part.removed ? "removed" : ""
                      }
                    >
                      {part.value}
                    </span>
                  ))}
                </div>
              )}
              <div className="actions between">
                <Copy text={docs[kind]} />
                {kind === "Resume" && kit.letter ? (
                  <Button
                    icon={Download}
                    disabled={dirty || !!busy}
                    onClick={() =>
                      void run({
                        action: "file",
                        id: job.id,
                        version: kit.id,
                        kind: "Resume",
                        format: "tex",
                      })
                    }
                  >
                    Overleaf source
                  </Button>
                ) : (
                  <select
                    disabled={locked}
                    className="version"
                    aria-label="Document style"
                    value={docs.style}
                    onChange={(event) =>
                      change({
                        style: event.target.value as Documents["style"],
                      })
                    }
                  >
                    {styles.map((style) => (
                      <option key={style}>{style}</option>
                    ))}
                  </select>
                )}
              </div>
            </div>
            <aside>
              {dirty ? (
                <p className="warning">
                  Unsaved changes. PDF checks will run on save.
                </p>
              ) : (
                <Report kit={kit} kind={kind} />
              )}
            </aside>
          </div>
        )}
        {section === "Form answers" && (
          <Questions docs={docs} job={job} change={change} disabled={locked} />
        )}
        {section === "Email" && (
          <div className="stack">
            <Field label="Subject">
              <input
                disabled={locked}
                value={docs.subject}
                onChange={(event) => change({ subject: event.target.value })}
              />
            </Field>
            <Field label="Message">
              <textarea
                rows={7}
                disabled={locked}
                value={docs.body}
                onChange={(event) => change({ body: event.target.value })}
              />
            </Field>
            <Field label="Main attachment">
              <select
                value={docs.attach}
                disabled={locked}
                onChange={(event) =>
                  change({ attach: event.target.value as "Resume" | "CV" })
                }
              >
                <option>Resume</option>
                <option>CV</option>
              </select>
            </Field>
            <CheckField
              label="Attach cover letter"
              checked={docs.includeLetter}
              disabled={locked}
              onChange={(includeLetter) => change({ includeLetter })}
            />
            <div className="actions">
              <Copy text={docs.body} />
              <a
                href={`mailto:?subject=${encodeURIComponent(docs.subject)}&body=${encodeURIComponent(docs.body)}`}
                className="btn"
              >
                <Mail size={16} />
                Open mail app
              </a>
            </div>
            <small>
              Mail app drafts do not include attachments. Add the downloaded
              PDFs before sending.
            </small>
          </div>
        )}
        {section === "Review" && (
          <div className="stack">
            <h3>Draft review</h3>
            {kit.template && <small>Preset: {kit.template}</small>}
            {kit.suggestions?.map(({ target, label, text }, position) => {
              const before =
                typeof target === "number"
                  ? docs.questions[target]?.answer
                  : docs[target];
              if (before === undefined) return null;
              return (
                <details key={position}>
                  <summary>AI suggestion / {label}</summary>
                  <div className="changes">
                    {diffLines(before, text).map((part, index) => (
                      <span
                        key={index}
                        className={
                          part.added ? "added" : part.removed ? "removed" : ""
                        }
                      >
                        {part.value}
                      </span>
                    ))}
                  </div>
                  <Button
                    icon={FileText}
                    disabled={
                      locked ||
                      stale ||
                      (typeof target === "number"
                        ? before !== kit.docs.questions[target]?.answer ||
                          docs.questions[target]?.prompt !==
                            kit.docs.questions[target]?.prompt
                        : before !== kit.docs[target])
                    }
                    onClick={() => {
                      if (typeof target === "number") {
                        change({
                          questions: docs.questions.map((field, index) =>
                            index === target
                              ? { ...field, answer: text }
                              : field,
                          ),
                        });
                        setSection("Form answers");
                      } else {
                        change({ [target]: text });
                        setSection(target);
                        setMode("Document");
                      }
                    }}
                  >
                    Use in editable draft
                  </Button>
                </details>
              );
            })}
            {kit.feedback.map((text, position) => (
              <p key={position}>{text}</p>
            ))}
            <details>
              <summary>Source evidence ({kit.evidence.length})</summary>
              {kit.evidence.map((text, position) => (
                <p key={position}>{text}</p>
              ))}
            </details>
            <details>
              <summary>Archived job description</summary>
              <p>{kit.description}</p>
            </details>
            <Button
              icon={Download}
              disabled={dirty || !!busy}
              onClick={() =>
                void run({
                  action: "file",
                  id: job.id,
                  version: kit.id,
                  kind: "Resume",
                  format: "zip",
                })
              }
            >
              Download private kit archive
            </Button>
            <div className="actions">
              {[
                docs.attach,
                ...(docs.includeLetter ? ["Cover letter" as const] : []),
              ].map((item) => (
                <Button
                  key={item}
                  icon={Download}
                  disabled={dirty || !!busy}
                  onClick={() =>
                    void run({
                      action: "file",
                      id: job.id,
                      version: kit.id,
                      kind: item,
                      format: "pdf",
                    })
                  }
                >
                  {item} PDF
                </Button>
              ))}
            </div>
            {!applied && !index && job.stage === "Drafted" && (
              <CheckField
                label="I reviewed the documents, facts, eligibility and answers. Mark ready without sending."
                checked={confirmed}
                onChange={setConfirmed}
              />
            )}
          </div>
        )}
        {!dirty &&
          !index &&
          !applied &&
          !stale &&
          !pending(job) &&
          (section === "Review" || section === "Form answers") && (
            <FormHandoff key={kit.id} kit={kit} job={job} />
          )}
        {pending(job) && (
          <p className="warning">
            {job.submission?.state === "sent"
              ? "Accepted by Gmail. Employer receipt is unconfirmed."
              : "Send status unknown. Check Gmail before any further action."}
          </p>
        )}
        {!dirty &&
          !applied &&
          job.stage === "Ready" &&
          !canMail &&
          !pending(job) && (
            <p className="muted">
              No verified Gmail route for this posting. Complete the employer
              form or email manually. Nothing has been submitted.
            </p>
          )}
        <div className="actions end divider">
          {dirty ? (
            <>
              <Button onClick={() => setDraft(null)}>Discard changes</Button>
              <Button
                primary
                icon={Save}
                loading={busy === "edit"}
                disabled={stale}
                onClick={async () => {
                  if (
                    await run(
                      { action: "edit", id: job.id, docs },
                      "New version saved",
                    )
                  ) {
                    setIndex(0);
                    setDraft(null);
                  }
                }}
              >
                Save version
              </Button>
            </>
          ) : (
            <>
              {(job.url || job.applyUrl || job.formUrl) && (
                <a
                  className="btn"
                  target="_blank"
                  rel="noreferrer"
                  href={job.formUrl || job.applyUrl || job.url}
                >
                  <ExternalLink size={15} />
                  Employer form
                </a>
              )}
              {!index && !pending(job) && (
                <Button icon={RefreshCw} onClick={() => open("review", job.id)}>
                  Redraft
                </Button>
              )}
              {!index &&
                !applied &&
                job.stage === "Drafted" &&
                (section !== "Review" ? (
                  <Button
                    primary
                    icon={CheckCheck}
                    onClick={() => setSection("Review")}
                  >
                    Review kit
                  </Button>
                ) : (
                  <Button
                    primary
                    icon={Check}
                    disabled={!confirmed || stale || !!busy}
                    onClick={() =>
                      void run(
                        {
                          action: "ready",
                          id: job.id,
                          version: kit.id,
                          confirm: true,
                        },
                        "Marked ready. Nothing sent.",
                      )
                    }
                  >
                    Mark ready
                  </Button>
                ))}
              {(job.stage === "Ready" || applied) && (
                <Button
                  primary={!canMail}
                  onClick={() => open("tracker", job.id)}
                >
                  {applied ? "Update status" : "Record submission"}
                </Button>
              )}
              {canMail && (
                <Button
                  primary
                  icon={Mail}
                  onClick={() => open("email", job.id)}
                >
                  Review Gmail send
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

function Email({ job }: { job: Job }) {
  const { data, run, busy, notify, open } = useApp();
  const [mail, setMail] = useState<{ access: string; preview: Preview }>();
  const [checked, setChecked] = useState(false);
  const connect = useGoogleLogin({
    scope: "openid email https://www.googleapis.com/auth/gmail.send",
    overrideScope: true,
    include_granted_scopes: false,
    hint: data.account,
    onSuccess: async (grant) => {
      const result = await run({
        action: "preview",
        id: job.id,
        access: grant.access_token,
      });
      if (result?.preview)
        setMail({ access: grant.access_token, preview: result.preview });
    },
    onError: () => notify("Gmail permission not granted.", true),
  });
  const preview = mail?.preview;
  return (
    <Modal title="Approve one email application">
      <div className="stack">
        <h3>
          {job.company} · {job.title}
        </h3>
        {!mail || !preview ? (
          <>
            <p>
              Gmail send permission for {data.account}. No mailbox reading.
              Review the exact message before approving.
            </p>
            <Button
              primary
              icon={Mail}
              loading={busy === "preview"}
              onClick={() => connect()}
            >
              Connect Gmail for review
            </Button>
          </>
        ) : (
          <>
            <p>
              From: {preview.from}
              <br />
              To: {preview.to}
              <br />
              Subject: {preview.subject}
            </p>
            <p>{preview.body}</p>
            <strong>Attachments: {preview.files.join(", ")}</strong>
            <small>
              Approval expires at{" "}
              {new Date(preview.expires).toLocaleTimeString()}.
            </small>
            <CheckField
              label="I approve sending this exact application to this recipient now."
              checked={checked}
              onChange={setChecked}
            />
            <Button
              primary
              icon={Send}
              disabled={!checked || !!busy}
              loading={busy === "send"}
              onClick={async () => {
                const result = await run({
                  action: "send",
                  id: job.id,
                  access: mail.access,
                  seal: preview.seal,
                  expires: preview.expires,
                  confirm: true,
                });
                setMail(undefined);
                setChecked(false);
                if (result) open("kit", job.id);
              }}
            >
              Approve and send
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
}

export function KitDialogs() {
  const { data, dialog } = useApp();
  const job = data.workspace.jobs.find((item) => item.id === dialog?.id);
  if (!job) return null;
  if (dialog?.kind === "review") return <Draft job={job} />;
  if (dialog?.kind === "kit" && job.kits[0]) return <KitEditor job={job} />;
  if (
    dialog?.kind === "email" &&
    data.gmail &&
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID
  )
    return (
      <GoogleOAuthProvider clientId={process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID}>
        <Email job={job} />
      </GoogleOAuthProvider>
    );
  return null;
}
