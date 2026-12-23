import { useState } from "react";
import { ArrowRight, FileUp, Link2 } from "lucide-react";
import {
  captureOpening,
  captureSchema,
  postingLink,
  type Opening,
} from "../domain/public-jobs.ts";
import type { Lead } from "../domain/inbox.ts";
import { Problem } from "../domain/workspace.ts";
import { LocalDialog } from "./public-tools";
import { Button, CheckField, Field } from "./shared";

const empty = {
  url: "",
  company: "",
  title: "",
  location: "",
  description: "",
  deadline: "",
  prompts: "",
};

export function PublicIntake({
  jobs,
  close,
  add,
}: {
  jobs: Opening[];
  close: () => void;
  add: (job: Opening) => void;
}) {
  const [draft, setDraft] = useState(empty);
  const [verified, verify] = useState(false);
  const [rows, setRows] = useState<Lead[]>([]);
  const [index, select] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const destination = captureSchema.shape.url.safeParse(draft.url.trim());
  const existing =
    destination.success &&
    jobs.find((job) => postingLink(job.url) === postingLink(destination.data));
  const update = (fields: Partial<typeof empty>) => {
    setDraft({ ...draft, ...fields });
    verify(false);
    setError("");
  };
  const fill = (item: Lead, position: number) => {
    select(position);
    update({
      ...empty,
      url: item.url,
      company: item.company.endsWith("unconfirmed") ? "" : item.company,
      title: item.title.endsWith("unconfirmed") ? "" : item.title,
      location: item.location,
      description: item.description,
    });
  };
  async function load(file: File) {
    setBusy(true);
    setRows([]);
    try {
      if (file.size > 2000000) throw new Error();
      const { pipelineRows } = await import("../domain/inbox.ts");
      const items = pipelineRows(await file.text());
      if (!items.length) throw new Error();
      setRows(items);
      fill(items[0], 0);
    } catch {
      setError(
        "No usable roles found. Choose an export under 2 MB with HTTPS posting links.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <LocalDialog title="Add job" close={close} wide>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          if (existing) return add(existing);
          if (!verified) return;
          setBusy(true);
          try {
            add(await captureOpening({ ...draft, url: draft.url.trim() }));
          } catch (problem) {
            setError(
              problem instanceof Problem
                ? problem.message
                : "Check the job details and secure posting URL.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <details>
          <summary>Import from Career-Ops or AI Job Search</summary>
          <div className="py-3">
            <Field label="Pipeline or results file">
              <input
                type="file"
                accept=".md,.json,.ndjson,.csv,.tsv"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void load(file);
                }}
              />
            </Field>
          </div>
        </details>
        {rows.length > 0 && (
          <Field label={`Choose a job (${rows.length})`}>
            <select
              value={index}
              onChange={(event) =>
                fill(
                  rows[Number(event.target.value)],
                  Number(event.target.value),
                )
              }
            >
              {rows.map((row, position) => (
                <option key={row.url} value={position}>
                  {row.company} / {row.title} / {new URL(row.url).hostname}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Posting URL">
          <input
            type="url"
            required
            maxLength={1800}
            value={draft.url}
            onChange={(event) => update({ url: event.target.value })}
            placeholder="https://..."
          />
        </Field>
        {existing ? (
          <div className="row">
            <Link2 size={18} />
            <strong>
              {existing.title} / {existing.company}
            </strong>
          </div>
        ) : (
          <>
            <div className="form-grid">
              <Field label="Company">
                <input
                  required
                  maxLength={100}
                  value={draft.company}
                  onChange={(event) => update({ company: event.target.value })}
                />
              </Field>
              <Field label="Job title">
                <input
                  required
                  maxLength={250}
                  value={draft.title}
                  onChange={(event) => update({ title: event.target.value })}
                />
              </Field>
              <Field label="Job location">
                <input
                  maxLength={250}
                  value={draft.location}
                  onChange={(event) => update({ location: event.target.value })}
                />
              </Field>
              <Field label="Deadline">
                <input
                  type="date"
                  value={draft.deadline}
                  onChange={(event) => update({ deadline: event.target.value })}
                />
              </Field>
              <Field label="Job description" full>
                <textarea
                  rows={6}
                  required
                  maxLength={32000}
                  minLength={30}
                  value={draft.description}
                  onChange={(event) =>
                    update({ description: event.target.value })
                  }
                />
              </Field>
              <Field label="Text questions (one per line)" full>
                <textarea
                  rows={2}
                  maxLength={7500}
                  value={draft.prompts}
                  onChange={(event) => update({ prompts: event.target.value })}
                />
              </Field>
            </div>
            <small>
              The posting stays in this tab. No link is fetched or form filled.
            </small>
            <CheckField
              label="I verified the job, description and employer destination."
              checked={verified}
              onChange={verify}
            />
          </>
        )}
        {error && (
          <p role="alert" className="warning">
            {error}
          </p>
        )}
        <div className="actions end">
          <Button
            primary
            icon={existing ? ArrowRight : FileUp}
            submit
            loading={busy}
            disabled={
              !existing &&
              (!verified || !captureSchema.safeParse(draft).success)
            }
          >
            {existing ? "Open existing job" : "Add to review"}
          </Button>
        </div>
      </form>
    </LocalDialog>
  );
}
