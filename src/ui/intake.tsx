import { useState } from "react";
import { diffLines } from "diff";
import {
  Check,
  FileUp,
  History,
  Link2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import {
  contracts,
  emptyWorkspace,
  modeOptions,
  sources,
  styles,
  type Board,
  type Job,
  type Listing,
  type Preferences,
  type Profile,
} from "../domain/workspace.ts";
import {
  evaluate,
  evidenceLines,
  termsIn,
  warnings,
} from "../domain/evaluation.ts";
import {
  Button,
  CheckField,
  dateLabel,
  Field,
  FitLabel,
  IconButton,
  Logo,
  Modal,
  Select,
  useApp,
} from "./shared";

export function ProfileForm() {
  const { data, run, busy, upload, navigate, notify } = useApp();
  const { sample, profile } = data.workspace;
  const [draft, setDraft] = useState<Profile>(() =>
    sample ? emptyWorkspace().profile : profile,
  );
  const [confirmed, setConfirmed] = useState(false);
  const [method, setMethod] = useState<"Resume" | "Guided entry">("Resume");
  const [entry, setEntry] = useState("");
  const [kind, setKind] = useState("Experience");
  const [more, setMore] = useState(false);
  function update(change: Partial<Profile>) {
    setConfirmed(false);
    setDraft((previous) => ({ ...previous, ...change }));
  }
  function input(
    label: string,
    key: keyof Omit<Profile, "confirmed" | "cv">,
    placeholder = "",
    required = false,
  ) {
    return (
      <Field label={label}>
        <input
          value={draft[key]}
          required={required}
          maxLength={250}
          type={key === "email" ? "email" : "text"}
          placeholder={placeholder}
          onChange={(event) => update({ [key]: event.target.value })}
        />
      </Field>
    );
  }
  const skills = termsIn(
    evidenceLines(draft.cv).join("\n"),
    data.workspace.preferences.keywords,
  );
  const emails = [
    ...new Set(draft.cv.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi) ?? []),
  ];
  return (
    <form
      className="stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!confirmed) return;
        if (
          await run({
            action: "profile",
            profile: { ...draft, source: draft.source || "Entered manually" },
            confirm: true,
          })
        ) {
          navigate("matches");
          notify("Profile saved. Matches recalculated.");
        }
      }}
    >
      {sample && (
        <p className="warning">
          Saving your profile removes fictional jobs and sample history. Your
          own saved roles stay in this browser.
        </p>
      )}
      <div className="form-grid">
        {input("Full name", "name", "Your name", true)}
        {input("Email", "email", "you@example.com", true)}
        {input("Location", "location", "City, country")}
        {input("Phone", "phone")}
        <Field label="Portfolio and profile links" full>
          <input
            type="text"
            value={draft.links}
            maxLength={250}
            onChange={(event) => update({ links: event.target.value })}
          />
        </Field>
      </div>
      <div className="tabs">
        {(["Resume", "Guided entry"] as const).map((tab) => (
          <button
            type="button"
            key={tab}
            aria-pressed={tab === method}
            onClick={() => setMethod(tab)}
          >
            {tab}
          </button>
        ))}
      </div>
      {method === "Resume" ? (
        <label className="upload-area">
          <FileUp size={22} />
          <span>
            <strong>
              {busy === "upload" ? "Extracting text" : "Import resume"}
            </strong>
            <small>PDF, DOCX, TXT, Markdown or TeX · 4 MB max</small>
          </span>
          <input
            type="file"
            aria-label="Import resume"
            accept=".pdf,.docx,.txt,.md,.tex"
            disabled={!!busy}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              if (file.size > 4000000) {
                notify("Select a file under 4 MB.", true);
                return;
              }
              const text = await upload(file);
              if (!text) return;
              const cv = draft.cv ? `${draft.cv}\n\n${text}` : text;
              if (cv.length > 32000) {
                notify(
                  "Combined text exceeds 32,000 characters. Shorten the profile before appending.",
                  true,
                );
                return;
              }
              const first = text.split("\n")[0];
              update({
                cv,
                name:
                  draft.name ||
                  (/^[\p{L} .'-]{3,70}$/u.test(first) ? first.trim() : ""),
                email:
                  draft.email ||
                  text.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0] ||
                  "",
                source: file.name.slice(0, 250),
              });
            }}
          />
        </label>
      ) : (
        <div className="stack compact">
          <Field label="Section">
            <Select
              label="Profile section"
              value={kind}
              options={[
                "Experience",
                "Projects",
                "Education",
                "Skills",
                "Certifications",
                "Awards",
                "Publications",
                "Languages",
              ]}
              onChange={setKind}
            />
          </Field>
          <Field
            label={
              kind === "Experience"
                ? "Where did you work, when and what changed because of your work?"
                : `What ${kind.toLowerCase()} can you verify?`
            }
          >
            <textarea
              rows={3}
              value={entry}
              onChange={(event) => setEntry(event.target.value)}
            />
          </Field>
          <Button
            icon={Plus}
            disabled={!entry.trim()}
            onClick={() => {
              update({
                cv: `${draft.cv}\n\n${kind.toUpperCase()}\n${entry.trim()}`.trim(),
              });
              setEntry("");
            }}
          >
            Add to master resume
          </Button>
        </div>
      )}
      <Field label={`Master resume${draft.source ? ` · ${draft.source}` : ""}`}>
        <textarea
          value={draft.cv}
          rows={9}
          minLength={25}
          maxLength={32000}
          required
          placeholder="Experience, projects, education, achievements and skills"
          onChange={(event) => update({ cv: event.target.value })}
        />
      </Field>
      {emails.some((email) => email !== draft.email) && (
        <p className="warning">
          Your source includes another email. Verify contact details before
          saving.
        </p>
      )}
      {!!skills.length && (
        <div className="tag-set">
          {skills.map((skill) => (
            <span className="tag" key={skill}>
              {skill}
            </span>
          ))}
        </div>
      )}
      <button
        type="button"
        className="link"
        onClick={() => setMore(!more)}
        aria-expanded={more}
      >
        {more ? "Hide" : "Edit"} career goals, eligibility and writing style
      </button>
      {more && (
        <div className="form-grid">
          {input("Career goals", "goals")}
          {input("Writing voice", "voice")}
          {input("Language", "language")}
          {input("Availability", "availability")}
          {input("Work authorization by country", "authorization")}
        </div>
      )}
      <CheckField
        label="I reviewed this information and confirm it is accurate."
        checked={confirmed}
        onChange={setConfirmed}
      />
      <div className="actions end">
        <Button
          primary
          icon={Check}
          submit
          disabled={!confirmed || !!busy}
          loading={busy === "profile"}
        >
          Confirm profile
        </Button>
      </div>
    </form>
  );
}

function PreferencesForm() {
  const { data, run, busy, close, notify } = useApp();
  const { preferences, campaigns } = data.workspace;
  const [draft, setDraft] = useState<Preferences>(preferences);
  const [name, setName] = useState("");
  const [provider, setProvider] = useState<Board["provider"]>("Greenhouse");
  const [slug, setSlug] = useState("");
  const update = (values: Partial<Preferences>) =>
    setDraft((previous) => ({ ...previous, ...values }));
  const text = (
    key: "roles" | "places" | "excluded" | "dealbreakers" | "keywords",
    label: string,
    full = false,
  ) => (
    <Field label={label} full={full}>
      <input
        type="text"
        value={draft[key]}
        onChange={(event) => update({ [key]: event.target.value })}
      />
    </Field>
  );
  const key = (board: Board) => `${board.provider}: ${board.slug}`;
  const available = [
    ...data.boards,
    ...draft.boards.filter(
      (board) => !data.boards.some((item) => key(item) === key(board)),
    ),
  ];
  const extra = { provider, slug: slug.trim() };
  return (
    <form
      className="stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (
          await run({ action: "preferences", settings: draft, campaign: name })
        ) {
          close();
          notify("Preferences saved");
        }
      }}
    >
      {!!campaigns.length && (
        <div className="stack compact">
          <h3>Saved searches</h3>
          {campaigns.map((item) => (
            <div className="row between" key={item.name}>
              <button
                type="button"
                className="link"
                onClick={() => {
                  setName(item.name);
                  setDraft(item.settings);
                }}
              >
                {item.name}
              </button>
              <IconButton
                icon={Trash2}
                label={`Remove ${item.name}`}
                onClick={() =>
                  void run({ action: "forgetCampaign", name: item.name })
                }
              />
            </div>
          ))}
        </div>
      )}
      <div className="form-grid">
        {text(
          "roles",
          "Target titles or title fragments, comma separated",
          true,
        )}
        {text("places", "Locations")}
        {text("keywords", "Additional skills to score")}
        {text("excluded", "Excluded employers")}
        {text("dealbreakers", "Excluded phrases")}
        <Field label="Minimum annual INR">
          <input
            type="number"
            value={draft.salary || ""}
            placeholder="No minimum"
            min={0}
            max={99999999}
            onChange={(event) => update({ salary: Number(event.target.value) })}
          />
        </Field>
        <Field label={`Minimum fit for scans: ${draft.minimumFit}%`}>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={draft.minimumFit}
            onChange={(event) =>
              update({ minimumFit: Number(event.target.value) })
            }
          />
        </Field>
      </div>
      <CheckField
        label="Check India eligibility for remote roles"
        checked={draft.remoteIndia}
        onChange={(remoteIndia) => update({ remoteIndia })}
      />
      <fieldset>
        <legend>Job types</legend>
        <div className="option-grid">
          {contracts.map((type) => (
            <CheckField
              key={type}
              label={type}
              checked={draft.types.includes(type)}
              onChange={(checked) =>
                update({
                  types: checked
                    ? [...draft.types, type]
                    : draft.types.filter((item) => item !== type),
                })
              }
            />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Work modes</legend>
        <div className="option-grid">
          {modeOptions.map((mode) => (
            <CheckField
              key={mode}
              label={mode}
              checked={draft.modes.includes(mode)}
              onChange={(checked) =>
                update({
                  modes: checked
                    ? [...draft.modes, mode]
                    : draft.modes.filter((item) => item !== mode),
                })
              }
            />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Employer boards</legend>
        <div className="option-grid">
          {available.map((board) => (
            <CheckField
              key={key(board)}
              label={key(board)}
              checked={draft.boards.some((item) => key(item) === key(board))}
              onChange={(checked) =>
                update({
                  boards: checked
                    ? [...draft.boards, board]
                    : draft.boards.filter((item) => key(item) !== key(board)),
                })
              }
            />
          ))}
        </div>
        {!data.boards.length && (
          <p className="muted">No boards authorized on this deployment.</p>
        )}
      </fieldset>
      {data.local && (
        <div className="form-grid">
          <Field label="Board provider">
            <Select
              value={provider}
              options={sources}
              label="Board provider"
              onChange={(value) => setProvider(value as Board["provider"])}
            />
          </Field>
          <Field label="Permitted public employer board ID">
            <div className="row">
              <input
                value={slug}
                maxLength={64}
                onChange={(event) => setSlug(event.target.value)}
                placeholder="Employer slug"
              />
              <IconButton
                icon={Plus}
                label="Add employer board"
                disabled={
                  !/^[a-zA-Z0-9_-]{1,64}$/.test(extra.slug) ||
                  draft.boards.length >= 12 ||
                  draft.boards.some((board) => key(board) === key(extra))
                }
                onClick={() => {
                  update({ boards: [...draft.boards, extra] });
                  setSlug("");
                }}
              />
            </div>
          </Field>
        </div>
      )}
      <div className="form-grid">
        <Field label={data.local ? "Scan while open" : "Scan frequency"}>
          <Select
            label="Scan frequency"
            options={["Manual", "6 hours", "12 hours", "24 hours"]}
            value={draft.interval ? `${draft.interval} hours` : "Manual"}
            onChange={(value) =>
              update({
                interval: (parseInt(value) || 0) as Preferences["interval"],
              })
            }
          />
        </Field>
        <Field label="Follow-up interval in days (0 = off)">
          <input
            type="number"
            min={0}
            max={90}
            value={draft.followDays}
            onChange={(event) =>
              update({ followDays: Number(event.target.value) })
            }
          />
        </Field>
        <Field label="Document style">
          <Select
            label="Document style"
            value={draft.style}
            options={styles}
            onChange={(value) =>
              update({ style: value as Preferences["style"] })
            }
          />
        </Field>
        <Field label="Save as campaign (optional)">
          <input
            value={name}
            maxLength={65}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
      </div>
      <div className="actions end">
        <Button onClick={close}>Cancel</Button>
        <Button primary submit icon={Save} loading={busy === "preferences"}>
          Save preferences
        </Button>
      </div>
    </form>
  );
}

function AddJob() {
  const {
    run,
    busy,
    navigate,
    setQuery,
    data: { workspace },
  } = useApp();
  const [draft, setDraft] = useState<Listing>({
    company: "",
    title: "",
    type: "Unspecified",
    mode: "Unspecified",
    location: "",
    url: "",
    salary: "",
    description: "",
    deadline: "",
  });
  const [method, setMethod] = useState("Job description");
  const [questions, setQuestions] = useState("");
  const field = (
    key: keyof Listing,
    label: string,
    type = "text",
    required = false,
  ) => (
    <Field label={label} full={key === "url"}>
      <input
        type={type}
        value={draft[key]}
        required={required}
        onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
      />
    </Field>
  );
  const flags = warnings(draft.description);
  const trial =
    draft.description.trim().length >= 30 && draft.title && draft.company
      ? evaluate(draft, workspace.profile, workspace.preferences)
      : undefined;
  return (
    <Modal title="Add job" wide>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          const result = await run(
            method === "Job URL"
              ? { action: "link", url: draft.url }
              : {
                  action: "capture",
                  listing: draft,
                  prompts: questions
                    .split("\n")
                    .map((line) => line.trim())
                    .filter(Boolean),
                },
          );
          if (result?.selected) {
            setQuery("");
            const existing = result.snapshot?.workspace.jobs.find(
              (item) => item.id === result.selected,
            );
            navigate(
              existing?.events.some((item) => item.stage === "Applied")
                ? "tracker"
                : "matches",
              result.selected,
            );
          }
        }}
      >
        <div className="tabs">
          {["Job description", "Job URL"].map((tab) => (
            <button
              key={tab}
              type="button"
              aria-pressed={method === tab}
              onClick={() => setMethod(tab)}
            >
              {tab}
            </button>
          ))}
        </div>
        {field("url", "Posting URL (HTTPS)", "url", method === "Job URL")}
        {method === "Job description" && (
          <div className="form-grid">
            {field("company", "Company", "text", true)}
            {field("title", "Job title", "text", true)}
            {field("location", "Location")}
            {field("salary", "Salary or stipend")}
            <Field label="Work mode">
              <Select
                label="Work arrangement"
                options={modeOptions}
                value={draft.mode}
                onChange={(mode) =>
                  setDraft({ ...draft, mode: mode as Listing["mode"] })
                }
              />
            </Field>
            <Field label="Job type">
              <Select
                label="Contract type"
                options={contracts}
                value={draft.type}
                onChange={(type) =>
                  setDraft({ ...draft, type: type as Listing["type"] })
                }
              />
            </Field>
            {field("deadline", "Application deadline", "date")}
            <Field label="Full job description" full>
              <textarea
                rows={7}
                minLength={30}
                maxLength={32000}
                value={draft.description}
                required
                onChange={(event) =>
                  setDraft({ ...draft, description: event.target.value })
                }
              />
            </Field>
            <Field label="Application questions (optional, one per line)" full>
              <textarea
                rows={2}
                maxLength={7500}
                placeholder="Why this team? Maximum 150 words *"
                value={questions}
                onChange={(event) => setQuestions(event.target.value)}
              />
            </Field>
            {trial && (
              <div className="row full">
                <FitLabel score={trial.score} />
                <span className="muted">
                  {trial.gaps.length} gaps ·{" "}
                  {trial.conflicts.join(", ") ||
                    trial.checks.join(", ") ||
                    "Preview"}
                </span>
              </div>
            )}
            {!!flags.length && (
              <p className="warning full">{flags.join(" ")}</p>
            )}
          </div>
        )}
        <div className="actions end">
          <Button
            submit
            primary
            loading={!!busy}
            icon={method === "Job URL" ? Link2 : Plus}
          >
            {method === "Job URL" ? "Import posting" : "Add to matches"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function Changes({ job }: { job: Job }) {
  const { run, busy } = useApp();
  const [description, setDescription] = useState("");
  const [version, setVersion] = useState(0);
  const baseline = job.priorDescriptions[version]?.text || job.description;
  return (
    <Modal title="Posting changes" wide>
      <div className="stack">
        <h3>
          {job.title} · {job.company}
        </h3>
        {job.board ? (
          <Button
            icon={RefreshCw}
            loading={!!busy}
            onClick={() =>
              void run({ action: "refresh", id: job.id }, "Checked posting")
            }
          >
            Refresh posting
          </Button>
        ) : (
          <>
            <Field label="Current description from the same posting">
              <textarea
                rows={6}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </Field>
            <Button
              icon={History}
              loading={!!busy}
              disabled={
                description.trim().length < 30 ||
                description.trim() === job.description
              }
              onClick={async () => {
                if (await run({ action: "revise", id: job.id, description })) {
                  setVersion(0);
                  setDescription("");
                }
              }}
            >
              Confirm changed description
            </Button>
          </>
        )}
        {!!job.priorDescriptions.length && (
          <Field label="Archived version">
            <select
              value={version}
              onChange={(event) => setVersion(Number(event.target.value))}
            >
              {job.priorDescriptions.map((item, index) => (
                <option key={index} value={index}>
                  {dateLabel(item.at)} · v{job.priorDescriptions.length - index}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="changes">
          {diffLines(
            description ? job.description : baseline,
            description || job.description,
          ).map((part, index) => (
            <span
              key={index}
              className={part.added ? "added" : part.removed ? "removed" : ""}
            >
              {part.value}
            </span>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function Compare({ job }: { job: Job }) {
  const {
    data: { workspace },
  } = useApp();
  const others = workspace.jobs.filter(
    (other) => other.id !== job.id && other.stage !== "Hidden",
  );
  const [id, setId] = useState(others[0]?.id ?? "");
  const other = others.find((item) => item.id === id);
  return (
    <Modal title="Compare roles" wide>
      <div className="stack">
        {other ? (
          <Field label="Compare with">
            <select value={id} onChange={(event) => setId(event.target.value)}>
              {others.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.company}: {item.title}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <p>No other roles available.</p>
        )}
        <div className="form-grid">
          {[job, ...(other ? [other] : [])].map((item) => {
            const fit = evaluate(
              item,
              workspace.profile,
              workspace.preferences,
            );
            return (
              <section className="stack" key={item.id}>
                <div className="row">
                  <Logo company={item.company} />
                  <strong>{item.company}</strong>
                </div>
                <h3>{item.title}</h3>
                <div>
                  <FitLabel score={fit.score} />
                </div>
                <p>
                  {item.location} · {item.mode}
                  <br />
                  {item.salary || "Pay undisclosed"}
                  <br />
                  Deadline: {dateLabel(item.deadline)}
                </p>
                <p>
                  Missing:{" "}
                  {fit.gaps.map((term) => term.skill).join(", ") ||
                    "None detected"}
                </p>
                <p>
                  {[...fit.conflicts, ...fit.checks, ...fit.flags].join(" ")}
                </p>
              </section>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}

export function Intake() {
  const { dialog, data, busy, run, navigate, close, notify } = useApp();
  const job = data.workspace.jobs.find((item) => item.id === dialog?.id);
  switch (dialog?.kind) {
    case "add":
      return <AddJob />;
    case "profile":
      return (
        <Modal title="Master profile" wide>
          <ProfileForm />
        </Modal>
      );
    case "preferences":
      return (
        <Modal title="Search preferences" wide>
          <PreferencesForm />
        </Modal>
      );
    case "update":
      return job && <Changes job={job} />;
    case "compare":
      return job && <Compare job={job} />;
    case "delete":
      return (
        job && (
          <Modal title="Delete job record?">
            <div className="stack">
              <p>
                {job.company} · {job.title}
              </p>
              <p>
                All versions, answers and history for this job will be deleted.
              </p>
              <div className="actions end">
                <Button onClick={close}>Cancel</Button>
                <Button
                  danger
                  icon={Trash2}
                  disabled={!!busy}
                  onClick={async () => {
                    if (
                      await run({
                        action: "deleteJob",
                        id: job.id,
                        confirm: true,
                      })
                    )
                      navigate("matches");
                  }}
                >
                  Delete record
                </Button>
              </div>
            </div>
          </Modal>
        )
      );
    case "history":
      return (
        <Modal title="Import tracker CSV">
          <div className="stack">
            <p>
              Required columns: date (YYYY-MM-DD), company, role, status.
              Optional: notes.
            </p>
            <label className="upload-area">
              <Upload size={20} />
              Select CSV
              <input
                type="file"
                accept=".csv"
                disabled={!!busy}
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  if (file.size > 150000) {
                    notify("CSV is larger than 150 KB.", true);
                    return;
                  }
                  await run({
                    action: "importHistory",
                    csv: await file.text(),
                  });
                }}
              />
            </label>
          </div>
        </Modal>
      );
    default:
      return null;
  }
}
