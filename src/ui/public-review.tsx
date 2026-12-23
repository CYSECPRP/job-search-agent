import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  FileArchive,
  MessageSquare,
  Puzzle,
  RefreshCw,
  Save,
  Unplug,
} from "lucide-react";
import { publicSite } from "../../extension/form.js";
import { countAnswer } from "../domain/application.ts";
import { practiceFeedback } from "../domain/coach.ts";
import { sensitive } from "../domain/evaluation.ts";
import type { FormPacket } from "../domain/forms.ts";
import { publicDetail, type Opening } from "../domain/public-jobs.ts";
import {
  assertCurrent,
  draftFiles,
  draftIssues,
  publicPacket,
  reviewedFields,
  type LocalDraft,
  type Material,
} from "../domain/public-kit.ts";
import { Problem, type Profile } from "../domain/workspace.ts";
import {
  Button,
  CheckField,
  Field,
  IconButton,
  Logo,
  saveBlob,
} from "./shared";

const helperKey = "rolelane:public:extension";
const idPattern = /^[a-p]{32}$/;
type Browser = Window & {
  chrome?: {
    runtime?: {
      sendMessage: (id: string, packet: FormPacket) => Promise<unknown>;
    };
  };
};

export function AssistantSetup({
  connected,
}: {
  connected?: (id: string) => void;
}) {
  const [saved, setSaved] = useState("");
  const [input, setInput] = useState("");
  const [temporary, setTemporary] = useState(false);
  useEffect(() => {
    try {
      const value = localStorage.getItem(helperKey) ?? "";
      if (idPattern.test(value)) {
        setInput(value);
        setSaved(value);
        connected?.(value);
      }
    } catch {
      setTemporary(true);
    }
  }, [connected]);
  function save(id: string) {
    setSaved(id);
    setInput(id);
    connected?.(id);
    try {
      if (id) localStorage.setItem(helperKey, id);
      else localStorage.removeItem(helperKey);
    } catch {
      setTemporary(true);
    }
  }
  return (
    <div className="stack compact">
      <div className="row between">
        <strong>Chrome / Edge</strong>
        <a className="link" href="./rolelane-assistant.zip" download>
          <Download size={16} />
          Download helper
        </a>
      </div>
      <Field label="Trusted extension ID on this device">
        <input
          maxLength={32}
          spellCheck={false}
          autoComplete="off"
          value={input}
          onChange={(event) => {
            setInput(event.target.value.trim());
            connected?.(event.target.value.trim() === saved ? saved : "");
          }}
        />
      </Field>
      <div className="actions">
        <Button
          icon={Save}
          disabled={!idPattern.test(input) || input === saved}
          onClick={() => save(input)}
        >
          Save ID
        </Button>
        {saved && (
          <Button icon={Unplug} onClick={() => save("")}>
            Forget
          </Button>
        )}
        {saved && input === saved && (
          <small>
            {temporary
              ? "ID available for this tab only"
              : "ID saved on this device"}
          </small>
        )}
      </div>
      <small>
        Only the exact Rolelane Pages site can stage fields. Employer sign-in,
        uploads and submission stay with you.
      </small>
    </div>
  );
}

function Rehearsal({ draft }: { draft: LocalDraft }) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [checked, check] = useState(false);
  const { questions, plan } = draft.advice;
  const text = answers[index] ?? "";
  return (
    <div className="stack compact">
      <small>
        Question {index + 1} of {questions.length}
      </small>
      <Field label={questions[index]}>
        <textarea
          rows={5}
          maxLength={3000}
          aria-label="Practice answer"
          value={text}
          onChange={(event) => {
            setAnswers({ ...answers, [index]: event.target.value });
            check(false);
          }}
        />
      </Field>
      {checked && <p className="inline-tip">{practiceFeedback(text)}</p>}
      <div className="actions between">
        <Button
          icon={MessageSquare}
          disabled={!text.trim()}
          onClick={() => check(true)}
        >
          Check STAR structure
        </Button>
        <Button
          icon={ArrowRight}
          onClick={() => {
            setIndex((index + 1) % questions.length);
            check(false);
          }}
        >
          {index === questions.length - 1 ? "First question" : "Next question"}
        </Button>
      </div>
      <details>
        <summary>Preparation plan</summary>
        <p>{plan}</p>
      </details>
    </div>
  );
}

const tabs = ["Documents", "Answers", "Autofill", "Practice"] as const;

export function ReviewStudio({
  draft,
  profile,
  current,
  update,
  retry,
  applied,
}: {
  draft: LocalDraft;
  profile: Profile;
  current: Opening;
  update: (draft: LocalDraft) => void;
  retry: () => void;
  applied: boolean;
}) {
  const [tab, setTab] = useState<(typeof tabs)[number]>("Documents");
  const [material, setMaterial] = useState<Material>("Resume");
  const [checked, check] = useState(false);
  const [withAnswers, setWithAnswers] = useState(false);
  const [helper, setHelper] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [replace, setReplace] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const issues = draftIssues(draft, profile);
  const { fields, answers } = reviewedFields(draft, profile, withAnswers);
  const stale =
    current.updated !== draft.updated ||
    current.url !== draft.job.url ||
    current.title !== draft.job.title ||
    current.location !== draft.job.location;
  const handoff = tab === "Autofill";
  function invalidate() {
    check(false);
    setMessage("");
    setError("");
    setReplace(false);
  }
  async function finish() {
    if (busy || !checked || stale || issues.length || (handoff && applied))
      return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const latest = await publicDetail(
        current,
        AbortSignal.any([controller.signal, AbortSignal.timeout(14000)]),
        true,
      );
      assertCurrent(draft, latest);
      if (controller.signal.aborted) return;
      if (handoff) {
        const runtime = (window as Browser).chrome?.runtime;
        if (
          location.origin + location.pathname !== publicSite ||
          !runtime?.sendMessage ||
          !idPattern.test(helper)
        )
          throw new Problem(
            "This helper needs the published Rolelane site and the installed extension in Chrome or Edge.",
          );
        const packet = publicPacket(
          draft,
          profile,
          latest,
          withAnswers,
          checked,
        );
        const accepted = await runtime
          .sendMessage(helper, packet)
          .catch(() => false);
        if (accepted !== true)
          throw new Problem(
            "The extension declined this request. Check the installed ID and destination.",
          );
        setMessage(
          "Staged for five minutes. No application has been submitted.",
        );
      } else {
        const [{ zipSync, strToU8 }, { wordBytes }] = await Promise.all([
          import("fflate"),
          import("../domain/word.ts"),
        ]);
        const entries: Record<string, Uint8Array> = {};
        for (const [name, value] of Object.entries(draftFiles(draft, profile)))
          entries[name] = strToU8(value);
        for (const name of ["Resume", "CV", "Cover letter"] as const)
          entries[`${name.replaceAll(" ", "-")}.docx`] = await wordBytes(
            draft.docs[name],
          );
        if (controller.signal.aborted) return;
        const bytes = zipSync(entries);
        saveBlob(
          `rolelane-private-kit-${current.key}.zip`,
          new Blob([Uint8Array.from(bytes)], { type: "application/zip" }),
        );
        setMessage(
          "Private draft archive prepared. No application has been submitted.",
        );
      }
    } catch (problem) {
      setError(
        problem instanceof Problem
          ? problem.message
          : "Could not check the latest employer listing. Retry before continuing.",
      );
    } finally {
      check(false);
      setBusy(false);
    }
  }
  return (
    <>
      <div className="row between studio-role">
        <div className="row">
          <Logo company={current.company} />
          <div>
            <h3>{draft.job.title}</h3>
            <small>
              {current.company} / {current.location}
            </small>
          </div>
        </div>
        <div className="studio-score">
          <strong>{draft.fit.coverage}%</strong>
          <small>Keyword coverage</small>
        </div>
      </div>
      <nav className="tabs studio-tabs" aria-label="Kit sections">
        {tabs
          .filter(
            (name) =>
              name !== "Autofill" || (!current.captured && !current.origin),
          )
          .map((name) => (
            <button
              type="button"
              key={name}
              disabled={busy}
              aria-pressed={tab === name}
              onClick={() => {
                invalidate();
                setTab(name);
              }}
            >
              {name}
            </button>
          ))}
      </nav>
      {stale && (
        <p className="warning">
          This job has changed. Regenerate before continuing.
        </p>
      )}
      {tab === "Documents" && (
        <div className="stack compact">
          <div className="row between">
            <select
              className="text-input"
              aria-label="Document"
              value={material}
              onChange={(event) => setMaterial(event.target.value as Material)}
            >
              {Object.keys(draft.docs).map((kind) => (
                <option key={kind}>{kind}</option>
              ))}
            </select>
            <IconButton
              label="Copy draft"
              icon={Copy}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(draft.docs[material]);
                  setMessage("Draft copied");
                } catch {
                  setError("Clipboard not available. Select the text to copy.");
                }
              }}
            />
          </div>
          {material === "Resume" && profile.layout === "letter-v1" && (
            <small>
              Overleaf Letter source included. Page count and PDF layout require
              native compilation.
            </small>
          )}
          <textarea
            className="text-input studio-text"
            aria-label={`Edit ${material}`}
            rows={10}
            disabled={busy}
            maxLength={24000}
            value={draft.docs[material]}
            onChange={(event) => {
              invalidate();
              update({
                ...draft,
                docs: { ...draft.docs, [material]: event.target.value },
              });
            }}
          />
          <details>
            <summary>Resume evidence ({draft.fit.matched.length})</summary>
            {draft.fit.matched.map((term) => (
              <p key={term.skill}>
                <strong>{term.skill}:</strong> {term.evidence}
              </p>
            ))}
          </details>
          {!!draft.fit.gaps.length && (
            <small>
              Missing evidence:{" "}
              {draft.fit.gaps.map((term) => term.skill).join(", ")}
            </small>
          )}
          {draft.fit.checks.map((item) => (
            <small key={item}>{item}</small>
          ))}
        </div>
      )}
      {tab === "Answers" && (
        <div className="stack">
          {!draft.answers.length && (
            <p>
              No text questions were published. Check the employer form for
              additional fields.
            </p>
          )}
          {draft.answers.map((field, index) => (
            <div key={index} className="stack compact">
              {sensitive(field.prompt) ? (
                <p className="note">
                  {field.prompt}
                  <br />
                  <small>
                    Personal response required on the employer site.
                  </small>
                </p>
              ) : (
                <Field label={`${field.prompt}${field.required ? " *" : ""}`}>
                  <textarea
                    rows={3}
                    disabled={busy}
                    maxLength={5000}
                    value={field.answer}
                    onChange={(event) => {
                      invalidate();
                      update({
                        ...draft,
                        answers: draft.answers.map((item, position) =>
                          position === index
                            ? { ...item, answer: event.target.value }
                            : item,
                        ),
                      });
                    }}
                  />
                </Field>
              )}
              {!!field.limit && (
                <small>
                  {countAnswer(field)} / {field.limit} {field.unit}
                </small>
              )}
            </div>
          ))}
        </div>
      )}
      {handoff && (
        <>
          <AssistantSetup connected={setHelper} />
          <div className="stack compact divider">
            <h3>Fields for {current.company}</h3>
            {Object.entries(fields).map(([key, value]) => (
              <p key={key}>
                <strong>{key}: </strong>
                {value}
              </p>
            ))}
            <CheckField
              disabled={busy}
              checked={withAnswers}
              onChange={(value) => {
                invalidate();
                setWithAnswers(value);
              }}
              label="Include eligible non-sensitive answers"
            />
            {withAnswers && !answers.length && (
              <small>No eligible answers.</small>
            )}
            {answers.map((field, index) => (
              <p key={index}>
                <strong>{field.prompt}</strong>
                <br />
                {field.value}
              </p>
            ))}
            {applied && (
              <p className="warning">
                An application is already recorded for this job.
              </p>
            )}
          </div>
        </>
      )}
      {tab === "Practice" ? (
        <Rehearsal draft={draft} />
      ) : (
        <>
          {issues.map((issue) => (
            <p key={issue} className="warning">
              {issue}
            </p>
          ))}
          <CheckField
            disabled={busy || stale || !!issues.length || (handoff && applied)}
            checked={checked}
            onChange={check}
            label={
              handoff
                ? `I verified the exact ${current.company} page and permit these fields to be staged for this job only.`
                : "I reviewed the resume, answers and claims in this draft."
            }
          />
          {message && (
            <p role="status" className="inline-tip">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="warning">
              {error}
            </p>
          )}
          <div className="actions studio-actions">
            {replace ? (
              <Button danger onClick={retry}>
                Replace edits and regenerate
              </Button>
            ) : (
              <IconButton
                label="Regenerate kit"
                icon={RefreshCw}
                disabled={busy}
                onClick={() => setReplace(true)}
              />
            )}
            <a
              className="btn"
              href={current.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Employer site
              <ArrowUpRight size={16} />
            </a>
            <Button
              primary
              icon={handoff ? Puzzle : FileArchive}
              disabled={
                !checked ||
                !!issues.length ||
                stale ||
                (handoff && (!helper || applied))
              }
              loading={busy}
              onClick={() => void finish()}
            >
              {handoff ? "Stage reviewed fields" : "Download kit"}
            </Button>
          </div>
        </>
      )}
    </>
  );
}
