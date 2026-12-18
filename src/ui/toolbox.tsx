import { useState } from "react";
import { ArrowUpRight, Download, Play, RefreshCw } from "lucide-react";
import {
  references,
  toolGroups,
  type Reference,
  type ToolTarget,
  type VersionReport,
} from "../domain/catalog.ts";
import { hasApplied } from "../domain/application.ts";
import { Button, Field, IconButton, Select, saveBlob, useApp } from "./shared";
import type { Result } from "../domain/commands.ts";

const example = {
  company: "Example Labs",
  slug: "example",
  url: "https://example.org/careers",
  format: "JSON",
  fields: { title: "role", url: "link" },
  minutes: 15,
};
export function SourceStudio() {
  const { run, busy, open, notify } = useApp();
  const [recipe, setRecipe] = useState(JSON.stringify(example, null, 2));
  const [sample, setSample] = useState(
    '[{"role":"Data Intern","link":"/careers/one","description":"Build reporting tools using Python and SQL.","location":"Pune"}]',
  );
  const [result, setResult] = useState<Result>();
  return (
    <div className="stack">
      <div className="row between">
        <h2>Portal studio</h2>
        <Button onClick={() => open("preferences")}>Configured sources</Button>
      </div>
      <div className="actions">
        {["JSON-LD", "RSS/Atom", "JSON", "Markdown"].map((format) => (
          <Button
            key={format}
            onClick={() => {
              const pack = {
                ...example,
                format,
                fields: format === "JSON" ? example.fields : undefined,
              };
              setRecipe(JSON.stringify(pack, null, 2));
              setSample(
                format === "JSON"
                  ? '[{"role":"Data Intern","link":"/jobs/1","description":"Build Python reports for the engineering team.","location":"Pune"}]'
                  : format === "JSON-LD"
                    ? '{"@type":"JobPosting","title":"Data Intern","url":"/jobs/1","description":"Build data reporting tools using SQL.","jobLocation":{"address":{"addressCountry":"India"}}}'
                    : format === "Markdown"
                      ? "- [ ] https://example.org/jobs/1 | Example Labs | Data Intern | Pune"
                      : "<rss><channel><item><title>Data Intern</title><link>https://example.org/jobs/1</link><description>Build Python reports for our engineering team.</description></item></channel></rss>",
              );
              setResult(undefined);
            }}
          >
            {format}
          </Button>
        ))}
      </div>
      <div className="form-grid">
        <Field label="Portal configuration / JSON">
          <textarea
            rows={12}
            spellCheck={false}
            value={recipe}
            maxLength={8192}
            onChange={(event) => {
              setRecipe(event.target.value);
              setResult(undefined);
            }}
          />
        </Field>
        <Field label="Public feed sample">
          <textarea
            rows={12}
            spellCheck={false}
            value={sample}
            maxLength={200000}
            onChange={(event) => {
              setSample(event.target.value);
              setResult(undefined);
            }}
          />
        </Field>
      </div>
      <div className="actions">
        <Button
          icon={Play}
          primary
          disabled={!!busy || !recipe || !sample}
          onClick={async () =>
            setResult(await run({ action: "feedTest", recipe, sample }))
          }
        >
          Validate sample
        </Button>
        <Button
          icon={Download}
          disabled={!result?.recipe}
          onClick={() => {
            if (result?.recipe)
              saveBlob(
                "rolelane-source.json",
                result.recipe,
                "application/json",
              );
          }}
        >
          Export tested pack
        </Button>
        <label className="link">
          Open source pack
          <input
            className="sr-only"
            type="file"
            accept=".json"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (file.size > 8192)
                return notify("Source pack exceeds 8 KB.", true);
              setRecipe(await file.text());
              setResult(undefined);
            }}
          />
        </label>
      </div>
      <small>
        Sample test only. Scheduled use requires an authorized operator and an
        approved HTTPS source.
      </small>
      {result?.previewRows?.map((item) => (
        <div key={item.url} className="divider">
          <h3>{item.title}</h3>
          <small>
            {item.company} / {item.location} / {item.url}
          </small>
          <p>{item.description.slice(0, 350) || "JD required"}</p>
        </div>
      ))}
    </div>
  );
}

export function ToolIndex() {
  const { data, run, busy, navigate, open } = useApp();
  const [query, setQuery] = useState("");
  const [project, setProject] = useState("Both");
  const [report, setReport] = useState<VersionReport[]>();
  const [selection, setSelection] = useState("");
  const jobs = data.workspace.jobs.filter((job) => job.stage !== "Hidden");
  const job = jobs.find((item) => item.id === selection) ?? jobs[0];
  const term = query
    .trim()
    .toLowerCase()
    .replace(/^\/(?:career-ops\s*)?/, "");
  const choose = (target: ToolTarget) => {
    switch (target) {
      case "report":
      case "research":
        if (job)
          navigate(
            hasApplied(job) ? "tracker" : "matches",
            job.id,
            "Match report",
          );
        else open("add");
        break;
      case "contacts":
      case "pitch":
      case "proposal":
      case "followup":
        if (job) open("outreach", job.id, target);
        else open("add");
        break;
      case "forms":
      case "draft":
      case "pdf":
      case "cover":
      case "message":
      case "ats":
      case "text":
      case "tex":
        if (!job) open("add");
        else if (job.incomplete) open("update", job.id);
        else open(job.kits.length ? "kit" : "review", job.id, target);
        break;
      case "profile":
      case "scan":
      case "reset":
        open(target);
        break;
      case "capture":
        open("add");
        break;
      case "evidence":
      case "sources":
      case "templates":
      case "triage":
      case "mail":
        navigate("tools", target);
        break;
      case "releases":
        void check();
        break;
      case "Plan":
      case "Practice":
      case "Debrief":
      case "Offer":
        navigate("interviews", job?.id, target);
        break;
      default:
        navigate(target);
    }
  };
  const check = async () =>
    setReport((await run({ action: "referenceCheck" }))?.releases);
  const selected = (Object.keys(references) as Reference[]).filter(
    (key) => project === "Both" || references[key].name === project,
  );
  const matches = toolGroups.filter((group) =>
    selected.some(
      (key) =>
        group[key] &&
        `${group.label} ${group[key]}`.toLowerCase().includes(term),
    ),
  );
  return (
    <div className="stack">
      <div className="row between">
        <h2>Tool index</h2>
        <Button
          icon={RefreshCw}
          loading={busy === "referenceCheck"}
          disabled={!!busy}
          onClick={() => void check()}
        >
          Check versions
        </Button>
      </div>
      <div className="form-grid">
        <Field label="Command or workflow">
          <input
            placeholder="/apply, scan, interview..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </Field>
        <Field label="Reference">
          <Select
            label="Project filter"
            options={["Both", references.jobs.name, references.career.name]}
            value={project}
            onChange={setProject}
          />
        </Field>
        {!!job && (
          <Field label="Selected job" full>
            <select
              value={job.id}
              onChange={(event) => setSelection(event.target.value)}
            >
              {jobs.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.company} / {item.title}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      <div className="data-list tool-index">
        {matches.map((group) => (
          <div className="data-row" key={group.label}>
            <div>
              <strong>{group.label}</strong> / {group.scope}
              {selected.map(
                (key) =>
                  group[key] && (
                    <small key={key}>
                      {references[key].name}: {group[key].split(" ").join(", ")}
                    </small>
                  ),
              )}
            </div>
            <IconButton
              label={`Open ${group.label}`}
              icon={ArrowUpRight}
              disabled={!!busy}
              onClick={() => choose(group.target)}
            />
          </div>
        ))}
        {!matches.length && <p>No matching workflow.</p>}
      </div>
      {selected.map((key) => {
        const ref = references[key];
        const status = report?.find((item) => item.project === key);
        const files =
          status?.tools.filter((path) => path.toLowerCase().includes(term)) ??
          [];
        return (
          <section className="stack compact" key={key}>
            <div className="row between">
              <h3>{ref.name}</h3>
              <a
                className="link"
                href={`https://github.com/${ref.repo}/releases`}
                target="_blank"
                rel="noreferrer"
              >
                Official releases <ArrowUpRight size={14} />
              </a>
            </div>
            <small>
              Reviewed: {ref.release} / {ref.commit.slice(0, 7)}
              {status ? ` / Latest: ${status.version}` : ""}
            </small>
            {status && !status.unavailable && (
              <>
                {status.version !== ref.release && (
                  <a
                    className="link"
                    href={`https://github.com/${ref.repo}/compare/${ref.commit}...${status.version}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Compare released changes
                  </a>
                )}
                {!!status.missing.length && (
                  <p className="warning">
                    Unmapped commands: {status.missing.join(", ")}
                  </p>
                )}
                <details>
                  <summary>
                    External utilities and providers ({files.length})
                  </summary>
                  <div className="import-list stack compact">
                    {files.map((path) => (
                      <a
                        className="link"
                        target="_blank"
                        rel="noreferrer"
                        key={path}
                        href={`https://github.com/${ref.repo}/blob/HEAD/${path}`}
                      >
                        {path}
                      </a>
                    ))}
                  </div>
                </details>
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
