import { useState } from "react";
import { diffLines } from "diff";
import {
  Check,
  FileUp,
  History,
  Link2,
  Search,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import {
  contracts,
  boardSchema,
  emptyWorkspace,
  modeOptions,
  sources,
  styles,
  type Board,
  type Employer,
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
  Copy,
  dateLabel,
  Field,
  FitLabel,
  IconButton,
  Logo,
  Modal,
  Select,
  useApp,
} from "./shared";

const interviewSteps = [
  [
    "Education",
    "What are you studying or what degree have you completed? Include the institution and dates.",
  ],
  [
    "Experience",
    "Which roles or internships have you held? Include dates, responsibilities and an outcome you can verify.",
  ],
  [
    "Projects",
    "What have you built? Describe your own contribution, tools and evidence links.",
  ],
  [
    "Skills",
    "Which skills have you used in real work, projects or coursework?",
  ],
  [
    "Achievements & Certifications",
    "Which completed awards, certifications or competitions can you document?",
  ],
  ["Goals", "What work would you like to do more often?"],
  [
    "Availability",
    "When could you start, and what schedule can you commit to?",
  ],
] as const;

function ProfileInterview({
  draft,
  update,
}: {
  draft: Profile;
  update: (profile: Partial<Profile>) => void;
}) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<string[]>(() =>
    interviewSteps.map(([label]) =>
      label === "Goals"
        ? draft.goals
        : label === "Availability"
          ? draft.availability
          : "",
    ),
  );
  const [done, setDone] = useState(false);
  const [label, question] = interviewSteps[step];
  const resume = interviewSteps
    .slice(0, 5)
    .flatMap(([heading], index) =>
      answers[index].trim() ? [`${heading}\n${answers[index].trim()}`] : [],
    )
    .join("\n\n");
  const merged = [draft.cv, resume].filter(Boolean).join("\n\n");
  if (done)
    return (
      <p className="inline-tip">
        Answers added to the editable profile below. Not confirmed yet.
      </p>
    );
  return (
    <div className="stack compact">
      <small>
        Profile interview / {step + 1} of {interviewSteps.length} / {label}
      </small>
      <progress max={interviewSteps.length} value={step + 1} />
      <Field label={question}>
        <textarea
          rows={5}
          maxLength={step < 5 ? 5000 : 250}
          value={answers[step]}
          onChange={(event) =>
            setAnswers((items) =>
              items.map((value, index) =>
                index === step ? event.target.value : value,
              ),
            )
          }
        />
      </Field>
      <div className="actions between">
        <Button disabled={!step} onClick={() => setStep(step - 1)}>
          Previous
        </Button>
        {step + 1 < interviewSteps.length ? (
          <Button primary onClick={() => setStep(step + 1)}>
            {answers[step].trim() ? "Next question" : "Skip"}
          </Button>
        ) : (
          <Button
            primary
            icon={Check}
            disabled={merged.length < 25 || merged.length > 32000}
            onClick={() => {
              update({
                cv: merged,
                goals: answers[5].trim().replace(/\s+/g, " "),
                availability: answers[6].trim().replace(/\s+/g, " "),
                source: draft.source || "Profile interview",
              });
              setDone(true);
            }}
          >
            Review answers
          </Button>
        )}
      </div>
    </div>
  );
}

export function ProfileForm() {
  const { data, run, busy, upload, navigate, notify } = useApp();
  const { sample, profile } = data.workspace;
  const [draft, setDraft] = useState<Profile>(() =>
    sample ? emptyWorkspace().profile : profile,
  );
  const [confirmed, setConfirmed] = useState(false);
  const [method, setMethod] = useState<"Resume" | "Guided entry" | "Interview">(
    "Resume",
  );
  const [entry, setEntry] = useState("");
  const [kind, setKind] = useState("Experience");
  const [more, setMore] = useState(false);
  function update(change: Partial<Profile>) {
    setConfirmed(false);
    setDraft((previous) => ({ ...previous, ...change }));
  }
  async function importResume(file: File) {
    if (file.size > 4000000) return notify("Select a file under 4 MB.", true);
    const text = await upload(file);
    if (!text) return;
    const letter = /\.tex$/i.test(file.name);
    const cv = draft.cv && !letter ? `${draft.cv}\n\n${text}` : text;
    if (cv.length > 32000)
      return notify(
        "Combined text exceeds 32,000 characters. Shorten the profile before appending.",
        true,
      );
    const header = text
      .split(/\n(?:summary|education|experience|projects)\s*\n/i)[0]
      .slice(0, 800);
    const first = header.split("\n")[0].trim();
    const links = [...new Set(header.match(/https:\/\/[^\s|]+/gi) ?? [])].join(
      " ",
    );
    update({
      cv,
      source: file.name.slice(0, 250),
      layout: letter ? "letter-v1" : draft.layout,
      name: draft.name || (/^[\p{L} .'-]{3,70}$/u.test(first) ? first : ""),
      email:
        draft.email || text.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0] || "",
      phone: draft.phone || header.match(/\+?\d[\d ()-]{7,17}\d/)?.[0] || "",
      links: draft.links || (links.length <= 250 ? links : ""),
    });
  }
  function input(
    label: string,
    key: keyof Omit<Profile, "confirmed" | "cv" | "proofs">,
    placeholder = "",
    required = false,
  ) {
    return (
      <Field label={label}>
        <input
          value={draft[key] ?? ""}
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
        {data.linkedIn?.name && (
          <Button onClick={() => update({ name: data.linkedIn!.name })}>
            Use LinkedIn name: {data.linkedIn.name}
          </Button>
        )}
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
        {(["Resume", "Guided entry", "Interview"] as const).map((tab) => (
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
      {method === "Interview" ? (
        <ProfileInterview draft={draft} update={update} />
      ) : method === "Resume" ? (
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
              await importResume(file);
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
      <Field label="Resume layout">
        <select
          value={draft.layout ?? "standard"}
          onChange={(event) =>
            update({ layout: event.target.value as Profile["layout"] })
          }
        >
          <option value="standard">Standard</option>
          <option value="letter-v1">
            Overleaf / Letter / 10 pt / one page
          </option>
        </select>
      </Field>
      <Field label={`Master resume${draft.source ? ` · ${draft.source}` : ""}`}>
        <textarea
          value={draft.cv}
          rows={9}
          minLength={25}
          maxLength={32000}
          required
          placeholder="Experience, projects, education, achievements and skills"
          onPaste={(event) => {
            const source = event.clipboardData.getData("text/plain");
            if (/\\(?:documentclass|begin\{document\})/.test(source)) {
              event.preventDefault();
              void importResume(
                new File([source], "Pasted resume.tex", { type: "text/plain" }),
              );
            }
          }}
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
          {input("First name for forms", "firstName")}
          {input("Last name for forms", "lastName")}
          {input("Portfolio URL for forms", "portfolio", "https://")}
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

function SourcePicker({
  draft,
  update,
}: {
  draft: Preferences;
  update: (change: Partial<Preferences>) => void;
}) {
  const { data, run, busy } = useApp();
  const [provider, setProvider] =
    useState<(typeof sources)[number]>("Greenhouse");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Employer[]>();
  const [recipe, setRecipe] = useState("");
  const [term, setTerm] = useState(draft.catalog?.query ?? "intern");
  const [country, setCountry] = useState(draft.catalog?.country ?? "IN");
  const fromLink = /^https:\/\//i.test(query);
  return (
    <div className="stack compact">
      <details className="source-picker">
        <summary>Find employers or detect a portal</summary>
        <div className="stack compact py-3">
          <div className="row">
            {!fromLink && (
              <Select
                label="Directory provider"
                value={provider}
                options={sources}
                onChange={(value) => {
                  setResults(undefined);
                  setProvider(value as typeof provider);
                }}
              />
            )}
            <input
              className="text-input"
              aria-label="Employer or board URL"
              placeholder="Employer ID prefix or HTTPS link"
              maxLength={1800}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setResults(undefined);
                setRecipe("");
              }}
            />
            <IconButton
              icon={Search}
              label="Look up employer"
              disabled={!!busy || query.trim().length < 2}
              onClick={async () => {
                const result = await run(
                  fromLink
                    ? { action: "detectSource", url: query.trim() }
                    : { action: "findEmployer", provider, query: query.trim() },
                );
                setResults(result?.employers);
                setRecipe(result?.recipe ?? "");
              }}
            />
          </div>
          {results?.length === 0 && (
            <small>No matching boards under this initial.</small>
          )}
          {results?.map(({ name, url, board }) => {
            const same = (item: Board) =>
              item.provider === board.provider && item.slug === board.slug;
            const enabled = data.local || data.boards.some(same);
            const selected = draft.boards.some(same);
            return (
              <div key={url} className="row between">
                <div>
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="link"
                  >
                    {name}
                  </a>
                  <small>
                    {" "}
                    / {board.provider}:{board.slug}
                  </small>
                </div>
                {enabled ? (
                  <IconButton
                    icon={selected ? Check : Plus}
                    label={selected ? "Selected" : `Add ${name} board`}
                    disabled={selected || draft.boards.length >= 120}
                    onClick={() => update({ boards: [...draft.boards, board] })}
                  />
                ) : (
                  <small>Operator approval needed</small>
                )}
              </div>
            );
          })}
          {recipe && (
            <>
              <h3>Structured portal configuration</h3>
              <pre className="note whitespace-pre-wrap break-all">{recipe}</pre>
              <Copy text={recipe} />
              <small>
                Pending operator approval and a structured feed check.
              </small>
            </>
          )}
          <small>
            Directory:{" "}
            <a
              className="link"
              href="https://github.com/career-ops-hq/career-ops/tree/main/employers"
              target="_blank"
              rel="noreferrer"
            >
              Career-Ops contributors
            </a>{" "}
            / CC BY 4.0 / filtered for supported boards.
          </small>
        </div>
      </details>
      <CheckField
        label="Search the Career-Ops Map with my title, country and search date only"
        checked={!!draft.catalog}
        onChange={(enabled) =>
          update({
            catalog: enabled
              ? { query: term, country, consent: true }
              : undefined,
          })
        }
      />
      {draft.catalog && (
        <div className="form-grid">
          <Field label="Map title keywords">
            <input
              required
              minLength={2}
              maxLength={100}
              value={draft.catalog.query}
              onChange={(event) => {
                setTerm(event.target.value);
                update({
                  catalog: { ...draft.catalog!, query: event.target.value },
                });
              }}
            />
          </Field>
          <Field label="Country code">
            <input
              required
              pattern="[A-Z]{2}"
              maxLength={2}
              value={draft.catalog.country}
              onChange={(event) => {
                const code = event.target.value.toUpperCase();
                setCountry(code);
                update({ catalog: { ...draft.catalog!, country: code } });
              }}
            />
          </Field>
          <small className="full">
            Shared catalog / 15 minute minimum refresh / no profile or
            application data.
          </small>
        </div>
      )}
    </div>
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
      <CheckField
        label="All technology internships and graduate roles"
        checked={!!draft.earlyTech}
        onChange={(earlyTech) => update({ earlyTech })}
      />
      <div className="form-grid">
        {!draft.earlyTech &&
          text(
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
      <CheckField
        label="I need sponsorship. Exclude explicit no-sponsorship roles."
        checked={!!draft.needsSponsor}
        onChange={(needsSponsor) => update({ needsSponsor })}
      />
      <Field label="Languages I can work in (optional filter)">
        <input
          maxLength={250}
          value={draft.languages ?? ""}
          placeholder="English, Hindi"
          onChange={(event) => update({ languages: event.target.value })}
        />
      </Field>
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
      <SourcePicker draft={draft} update={update} />
      {(data.companion || draft.readExports) && (
        <CheckField
          label="Import job exports and LinkedIn alerts from my private worker folder during scans"
          checked={!!draft.readExports}
          onChange={(readExports) => update({ readExports })}
        />
      )}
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
                maxLength={150}
                onChange={(event) => setSlug(event.target.value)}
                placeholder={
                  provider === "Workday" ? "tenant.wd5.Site" : "Employer slug"
                }
              />
              <IconButton
                icon={Plus}
                label="Add employer board"
                disabled={
                  !boardSchema.safeParse(extra).success ||
                  draft.boards.length >= 120 ||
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
      <CheckField
        label="Prepare eligible drafts automatically. Never submit without my approval."
        checked={!!draft.autoDraft}
        onChange={(autoDraft) =>
          update({ autoDraft, freeAI: autoDraft && draft.freeAI })
        }
      />
      {draft.autoDraft && (
        <CheckField
          label="Check approved employer pages before drafting"
          checked={!!draft.researchBeforeDraft}
          onChange={(researchBeforeDraft) => update({ researchBeforeDraft })}
        />
      )}
      {draft.autoDraft && data.ai && (
        <CheckField
          label={`Allow ${data.aiProvider} to rank selected resume excerpts against employer postings in the background.`}
          checked={
            !!draft.freeAI &&
            (draft.rankingProvider ?? "Workers AI Free") === data.aiProvider
          }
          onChange={(freeAI) =>
            update({
              freeAI,
              rankingProvider:
                data.aiProvider === "Local Ollama"
                  ? "Local Ollama"
                  : "Workers AI Free",
            })
          }
        />
      )}
      <div className="form-grid">
        <Field label={data.local ? "Scan while open" : "Scan frequency"}>
          <select
            aria-label="Scan frequency"
            value={draft.interval}
            onChange={(event) =>
              update({
                interval: Number(event.target.value) as Preferences["interval"],
              })
            }
          >
            <option value={0}>Manual</option>
            {[1, 5, 15].map((minutes) => (
              <option value={minutes / 60} key={minutes}>
                {minutes} {minutes === 1 ? "minute" : "minutes"}
              </option>
            ))}
            {[6, 12, 24].map((hours) => (
              <option value={hours} key={hours}>
                {hours} hours
              </option>
            ))}
          </select>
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
        value={draft[key] ?? ""}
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
                  listing: {
                    ...draft,
                    formUrl: draft.formUrl || undefined,
                    applyUrl: draft.applyUrl || undefined,
                  },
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
            {field("applyUrl", "Application URL", "url")}
            {field("formUrl", "Google Form URL", "url")}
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
  const correctable =
    (job.source === "Telegram" || !!job.incomplete) && !job.kits.length;
  const [lead, setLead] = useState({
    company: job.company,
    title: job.title,
    location: job.location,
    type: job.type,
  });
  const [description, setDescription] = useState(
    correctable ? job.description : "",
  );
  const [version, setVersion] = useState(0);
  const baseline = job.priorDescriptions[version]?.text || job.description;
  const previous = termsIn(description ? job.description : baseline);
  const current = termsIn(description || job.description);
  const introduced = current.filter((term) => !previous.includes(term));
  const removed = previous.filter((term) => !current.includes(term));
  return (
    <Modal title="Posting changes" wide>
      <div className="stack">
        <h3>
          {job.title} · {job.company}
        </h3>
        {job.board && (
          <Button
            icon={RefreshCw}
            loading={!!busy}
            onClick={() =>
              void run({ action: "refresh", id: job.id }, "Checked posting")
            }
          >
            Refresh posting
          </Button>
        )}
        {(!job.board || job.incomplete) && (
          <>
            {correctable && (
              <div className="form-grid">
                {(["company", "title", "location"] as const).map((key) => (
                  <Field
                    key={key}
                    label={
                      key === "company"
                        ? "Employer"
                        : key === "title"
                          ? "Job title"
                          : "Confirmed location"
                    }
                  >
                    <input
                      maxLength={250}
                      value={lead[key]}
                      onChange={(event) =>
                        setLead({ ...lead, [key]: event.target.value })
                      }
                    />
                  </Field>
                ))}
                <Field label="Job type">
                  <Select
                    label="Job type"
                    value={lead.type}
                    options={contracts}
                    onChange={(value) =>
                      setLead({ ...lead, type: value as Listing["type"] })
                    }
                  />
                </Field>
              </div>
            )}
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
                (correctable &&
                  (!lead.company.trim() ||
                    !lead.title.trim() ||
                    /unconfirmed$/i.test(lead.company) ||
                    /unconfirmed$|^LinkedIn job \d+$/i.test(lead.title))) ||
                (!correctable && description.trim() === job.description)
              }
              onClick={async () => {
                if (
                  await run(
                    {
                      action: "revise",
                      id: job.id,
                      description,
                      lead: correctable ? lead : undefined,
                    },
                    "Updated listing. Check the approval inbox.",
                  )
                ) {
                  setVersion(0);
                  setDescription("");
                }
              }}
            >
              {correctable
                ? "Confirm listing details"
                : "Confirm changed description"}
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
        {(!!introduced.length || !!removed.length) && (
          <div className="tag-set">
            {introduced.map((term) => (
              <span key={term} className="tag yes">
                Added: {term}
              </span>
            ))}
            {removed.map((term) => (
              <span key={term} className="tag attention">
                Removed: {term}
              </span>
            ))}
          </div>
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
        <Modal title="Import application history">
          <div className="stack">
            <p>
              Submitted applications only. AI Job Search CSV or Career-Ops
              Markdown table: date, company, role and status.
            </p>
            <label className="upload-area">
              <Upload size={20} />
              Import verified history
              <input
                type="file"
                accept=".csv,.md"
                disabled={!!busy}
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  if (file.size > 150000) {
                    notify("Tracker is larger than 150 KB.", true);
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
