import { useState } from "react";
import {
  BookOpen,
  Check,
  FileUp,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  candidateFacts,
  evidenceLines,
  termsIn,
  warnings,
} from "../domain/evaluation.ts";
import {
  iso,
  proofSchema,
  type Proof,
  type PublicProject,
} from "../domain/workspace.ts";
import { practiceFeedback } from "../domain/coach.ts";
import { Button, CheckField, Empty, Field, IconButton, useApp } from "./shared";

type Entry = Omit<Proof, "confirmed" | "at">;
const blank: Entry = {
  title: "",
  reference: "",
  kind: "Project",
  fact: "",
  interview: "",
  use: false,
};

export function Evidence() {
  const {
    data: { workspace },
    run,
    open,
    busy,
    upload,
    notify,
  } = useApp();
  const { profile } = workspace;
  const saved = profile.proofs ?? [];
  const [entry, setEntry] = useState(blank);
  const [editing, setEditing] = useState("");
  const [approved, setApproved] = useState(false);
  const [username, setUsername] = useState("");
  const [projects, setProjects] = useState<PublicProject[]>();
  const [text, setText] = useState("");
  const [reference, setReference] = useState("");
  const [sample, setSample] = useState("");
  const [removing, setRemoving] = useState("");
  const [source, setSource] = useState("Documents");
  const sentences = sample.split(/[.!?\n]+/).filter((value) => value.trim());
  const mean = Math.round(
    sample.trim().split(/\s+/).length / Math.max(1, sentences.length),
  );
  const voice = `${mean <= 16 ? "Short, direct" : "Detailed, explanatory"} sentences, about ${mean} words each. ${/\bI\b/i.test(sample) ? "First person" : "Impersonal tone"}. ${/\d/.test(sample) ? "Use verified metrics where relevant." : "Focus on concrete actions."}`;
  const update = (values: Partial<Entry>) => {
    setEntry((current) => ({ ...current, ...values }));
    setApproved(false);
  };
  const clear = () => {
    setEditing("");
    setEntry(blank);
    setApproved(false);
    setRemoving("");
  };
  const detected = termsIn(text, workspace.preferences.keywords);
  const known = new Set(
    termsIn(candidateFacts(profile), workspace.preferences.keywords),
  );
  const repeated = saved.some(
    (item) =>
      item.at !== editing &&
      item.fact.toLowerCase() === entry.fact.trim().toLowerCase(),
  );
  const unsafe =
    !!warnings(`${entry.title} ${entry.fact}`).length ||
    !evidenceLines(entry.fact).length;
  const save = async (proofs: Proof[]) => {
    if (
      await run(
        { action: "profile", profile: { ...profile, proofs }, confirm: true },
        "Evidence updated. Existing versions remain archived.",
      )
    )
      clear();
  };
  if (workspace.sample || !profile.confirmed)
    return (
      <Empty icon={BookOpen} title="Confirm your master profile first">
        <Button primary onClick={() => open("profile")}>
          Import resume
        </Button>
      </Empty>
    );
  return (
    <div className="stack">
      <div className="row between">
        <h2>Evidence library</h2>
        <small>
          {saved.filter((item) => item.use).length} in applications /{" "}
          {saved.length} saved
        </small>
      </div>
      <div className="segmented">
        {["Documents", "GitHub", "Writing voice"].map((item) => (
          <button
            key={item}
            onClick={() => setSource(item)}
            aria-pressed={source === item}
          >
            {item}
          </button>
        ))}
      </div>
      {source === "Documents" && (
        <>
          <label className="upload-area">
            <FileUp size={22} />
            <span>
              <strong>Supporting document</strong>
              <small>
                CV, transcript, course syllabus, portfolio, reference
              </small>
            </span>
            <input
              aria-label="Supporting document"
              type="file"
              accept=".pdf,.docx,.txt,.md,.tex"
              disabled={!!busy}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                const content = await upload(file);
                if (content) {
                  setText(content);
                  setReference(file.name.slice(0, 250));
                }
              }}
            />
          </label>
          <Field label="Source excerpt">
            <textarea
              rows={4}
              maxLength={32000}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </Field>
          {text && (
            <>
              <div className="tag-set">
                {detected.map((skill) => (
                  <span
                    className={`tag ${known.has(skill) ? "yes" : ""}`}
                    key={skill}
                  >
                    {skill} / {known.has(skill) ? "known" : "unconfirmed"}
                  </span>
                ))}
              </div>
              <details>
                <summary>Candidate evidence lines</summary>
                <div className="import-list">
                  {evidenceLines(text)
                    .filter(
                      (line) =>
                        line.trim().length >= 10 &&
                        line.length <= 600 &&
                        !warnings(line).length,
                    )
                    .slice(0, 80)
                    .map((line, index) => (
                      <button
                        key={index}
                        className="task-row w-full"
                        onClick={() =>
                          update({
                            fact: line.trim().replace(/^[-*] /, ""),
                            reference: reference || entry.reference,
                          })
                        }
                      >
                        {line}
                        <Plus size={15} />
                      </button>
                    ))}
                </div>
              </details>
            </>
          )}
        </>
      )}
      {source === "GitHub" && (
        <>
          <Field label="My personal GitHub username">
            <input
              maxLength={39}
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
                setProjects(undefined);
              }}
            />
          </Field>
          <div className="actions">
            <Button
              icon={Search}
              loading={busy === "projectEvidence"}
              disabled={!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/.test(username)}
              onClick={async () => {
                const response = await run({
                  action: "projectEvidence",
                  user: username,
                  confirm: true,
                });
                setProjects(response?.projects);
              }}
            >
              Look up my public repositories
            </Button>
            <small>Read-only / no sign-in or organization access</small>
          </div>
          {projects?.length === 0 && (
            <small>No eligible public projects found.</small>
          )}
          {!!projects?.length && (
            <div className="import-list">
              {projects.map((project) => (
                <div key={project.url} className="data-row">
                  <div>
                    <a
                      className="link"
                      href={project.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {project.title}
                    </a>
                    <small>
                      {project.language} / {project.updated.slice(0, 10)}
                    </small>
                    <p>{project.summary}</p>
                  </div>
                  <IconButton
                    icon={Plus}
                    label={`Use ${project.title} as a source`}
                    onClick={() => {
                      setEditing("");
                      update({
                        ...blank,
                        title: project.title,
                        reference: project.url,
                      });
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {source === "Writing voice" && (
        <>
          <Field label="My writing sample (browser only)">
            <textarea
              rows={5}
              maxLength={12000}
              value={sample}
              onChange={(event) => setSample(event.target.value)}
            />
          </Field>
          {sentences.length >= 2 && (
            <>
              <p className="note">{voice}</p>
              <Button
                disabled={!!busy}
                onClick={async () => {
                  if (
                    await run(
                      {
                        action: "profile",
                        profile: { ...profile, voice },
                        confirm: true,
                      },
                      "Writing preferences saved",
                    )
                  )
                    setSample("");
                }}
              >
                Use this writing style
              </Button>
            </>
          )}
        </>
      )}
      <div className="row between divider">
        <h3>{editing ? "Edit evidence" : "New evidence"}</h3>
        {editing && (
          <IconButton icon={X} label="Cancel evidence edit" onClick={clear} />
        )}
      </div>
      <div className="form-grid">
        <Field label="Evidence type">
          <select
            value={entry.kind}
            onChange={(event) =>
              update({ kind: event.target.value as Entry["kind"], use: false })
            }
          >
            {["Project", "Achievement", "Skill", "Interview story"].map(
              (value) => (
                <option key={value}>{value}</option>
              ),
            )}
          </select>
        </Field>
        <Field label="Title or skill group">
          <input
            value={entry.title}
            maxLength={100}
            onChange={(event) => update({ title: event.target.value })}
          />
        </Field>
        <Field label="Source name or project URL" full>
          <input
            value={entry.reference}
            maxLength={250}
            onChange={(event) => update({ reference: event.target.value })}
          />
        </Field>
        <Field label="What I did or earned" full>
          <input
            value={entry.fact}
            maxLength={600}
            onChange={(event) => update({ fact: event.target.value })}
          />
        </Field>
        <Field
          label="Private interview notes: situation, task, action, result, reflection"
          full
        >
          <textarea
            rows={4}
            value={entry.interview}
            maxLength={3200}
            onChange={(event) => update({ interview: event.target.value })}
          />
        </Field>
      </div>
      {entry.interview && <small>{practiceFeedback(entry.interview)}</small>}
      {repeated && (
        <p className="warning">This claim is already in the library.</p>
      )}
      {unsafe && (
        <p className="warning">Use a completed, verifiable achievement.</p>
      )}
      {entry.kind !== "Interview story" && (
        <CheckField
          label="Include this fact in matching and application drafts"
          checked={entry.use}
          onChange={(use) => update({ use })}
        />
      )}
      <CheckField
        label="I verified the source and my own contribution."
        checked={approved}
        onChange={setApproved}
      />
      <div className="actions">
        <Button
          icon={Check}
          primary
          disabled={!!busy || !approved || unsafe || repeated}
          onClick={() => {
            const item = proofSchema.safeParse({
              ...entry,
              confirmed: true,
              at: iso(),
            });
            if (!item.success)
              return notify(
                "A title, source and specific fact are required.",
                true,
              );
            void save([
              item.data,
              ...saved.filter((proof) => proof.at !== editing),
            ]);
          }}
        >
          Save evidence
        </Button>
      </div>
      {saved.map((item) => (
        <div className="data-row" key={item.at}>
          <div>
            <strong>{item.title}</strong> / {item.kind}
            <small>
              {item.reference} /{" "}
              {item.use ? "In applications" : "Private practice"}
            </small>
            <p>{item.fact}</p>
          </div>
          <div className="actions compact">
            <IconButton
              icon={Pencil}
              label={`Edit ${item.title}`}
              onClick={() => {
                setEntry(item);
                setEditing(item.at);
                setApproved(false);
              }}
            />
            {removing === item.at ? (
              <Button
                danger
                onClick={() =>
                  void save(saved.filter((other) => other.at !== item.at))
                }
              >
                Confirm removal
              </Button>
            ) : (
              <IconButton
                icon={Trash2}
                label={`Remove ${item.title}`}
                onClick={() => setRemoving(item.at)}
              />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
