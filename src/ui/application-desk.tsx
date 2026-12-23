import { useEffect, useState } from "react";
import { Check, Download, FileText, Trash2 } from "lucide-react";
import { ReviewStudio } from "./public-review";
import { z } from "zod";
import {
  candidateFacts,
  evidenceLines,
  termsIn,
} from "../domain/evaluation.ts";
import {
  emptyWorkspace,
  Problem,
  profileSchema,
  type Profile,
} from "../domain/workspace.ts";
import {
  publicDetail,
  type Opening,
  type PublicFeed,
} from "../domain/public-jobs.ts";
import { applicationDraft, type LocalDraft } from "../domain/public-kit.ts";
import {
  freshJobs,
  matchesRules,
  type AgentRules,
} from "../domain/job-agent.ts";
import { LocalDialog, resumeText } from "./public-tools";
import { Button, CheckField, Field, IconButton, saveBlob } from "./shared";

const profileFile = z.object({
  rolelaneProfile: z.literal(1),
  profile: profileSchema.omit({ proofs: true }),
});

export function useApplicationDesk(
  jobs: Opening[],
  live: PublicFeed[],
  queue: string[],
  applySkills: (skills: string[]) => void,
  rules: AgentRules,
  skills: string[],
) {
  const [profile, setProfile] = useState<Profile>();
  const [editing, edit] = useState(false);
  const [target, open] = useState("");
  const [automatic, automate] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, LocalDraft>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const current = jobs.find((job) => job.key === target);
  const eligible =
    automatic && queue.length ? new Set(freshJobs(live)) : undefined;
  const needed = (id: string) => !drafts[id] && !errors[id];
  const next =
    profile &&
    !editing &&
    (current && needed(current.key)
      ? current
      : automatic
        ? queue
            .map((id) => needed(id) && jobs.find((item) => item.key === id))
            .find(
              (item): item is Opening =>
                !!item &&
                !!eligible?.has(item) &&
                matchesRules(item, rules, skills),
            )
        : undefined);

  useEffect(() => {
    if (!next || !profile) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(14000),
    ]);
    async function prepare(job: Opening, candidate: Profile) {
      try {
        const detail = await publicDetail(job, signal, true);
        if (!detail)
          throw new Problem("The employer has changed or removed this role.");
        if (controller.signal.aborted) return;
        if (!current && !matchesRules(detail.job, rules, skills))
          throw new Problem(
            "The current posting no longer matches your search rules.",
          );
        const draft = applicationDraft(detail, candidate);
        setDrafts((previous) => ({ ...previous, [job.key]: draft }));
      } catch (error) {
        if (!controller.signal.aborted)
          setErrors((previous) => ({
            ...previous,
            [job.key]:
              error instanceof Problem
                ? error.message
                : "Unable to verify the employer's current description. Retry later.",
          }));
      }
    }
    void prepare(next, profile);
    return () => controller.abort();
  }, [next, profile, current, rules, skills]);

  function confirm(candidate?: Profile, auto = false) {
    setDrafts({});
    setErrors({});
    setProfile(candidate);
    automate(auto);
    applySkills(
      candidate
        ? termsIn(evidenceLines(candidateFacts(candidate)).join("\n"))
        : [],
    );
    edit(false);
    if (!candidate) open("");
  }
  function retry() {
    const remaining = { ...drafts };
    const problems = { ...errors };
    delete remaining[target];
    delete problems[target];
    setDrafts(remaining);
    setErrors(problems);
  }
  return {
    profile,
    editing,
    edit,
    confirm,
    target,
    current,
    open,
    automatic,
    drafts,
    errors,
    retry,
    preparing: next ? next.key : undefined,
    update: (draft: LocalDraft) =>
      setDrafts((previous) => ({ ...previous, [draft.job.id]: draft })),
  };
}
export type ApplicationDesk = ReturnType<typeof useApplicationDesk>;

export function ProfileEditor({ desk }: { desk: ApplicationDesk }) {
  const [draft, setDraft] = useState(desk.profile ?? emptyWorkspace().profile);
  const [auto, setAuto] = useState(desk.automatic);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const close = () => {
    desk.edit(false);
    if (!desk.profile) desk.open("");
  };
  const update = (fields: Partial<Profile>) => {
    setDraft({ ...draft, ...fields });
    setConfirmed(false);
    setError("");
  };
  async function importResume(file: File) {
    setConfirmed(false);
    setError("");
    setBusy(true);
    try {
      if (file.size > 4000000) throw new Error();
      if (/\.json$/i.test(file.name)) {
        const { profile } = profileFile.parse(JSON.parse(await file.text()));
        setDraft({ ...profile, confirmed: false });
        return;
      }
      const cv = await resumeText(file);
      if (cv.length > 32000)
        throw new Problem(
          "Resume exceeds 32,000 characters. Choose a shorter document.",
        );
      const email = cv.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
      const links = cv.match(
        /https:\/\/(?:www\.)?(?:linkedin\.com\/in|github\.com)\/[\w.-]+\/?/gi,
      );
      const first = cv.split("\n")[0].trim();
      setDraft({
        ...emptyWorkspace().profile,
        cv,
        name: /^[\p{L} .'\-]{2,90}$/u.test(first) ? first : "",
        email: email ?? "",
        links: [...new Set(links)].join(" ").slice(0, 250),
        layout: /\.tex$/i.test(file.name) ? "letter-v1" : "standard",
      });
    } catch (problem) {
      setError(
        problem instanceof Problem
          ? problem.message
          : "Check the file format and size, or paste your resume below.",
      );
    } finally {
      setBusy(false);
    }
  }
  const field = (
    label: string,
    key:
      | "name"
      | "email"
      | "phone"
      | "location"
      | "links"
      | "portfolio"
      | "firstName"
      | "lastName",
    type = "text",
  ) => (
    <Field label={label}>
      <input
        type={type}
        required={key === "name" || key === "email"}
        value={draft[key] ?? ""}
        maxLength={250}
        onChange={(event) => update({ [key]: event.target.value })}
      />
    </Field>
  );
  const valid =
    profileSchema.safeParse(draft).success &&
    !!draft.email.trim() &&
    !!draft.name.trim() &&
    draft.cv.trim().length >= 25;
  return (
    <LocalDialog title="Application profile" wide close={close}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid && confirmed && !busy)
            desk.confirm(
              profileSchema.parse({ ...draft, confirmed: true }),
              auto,
            );
        }}
      >
        <small>
          Private to this tab. Closing or reloading clears your resume and
          drafts.
        </small>
        <div className="form-grid">
          <Field
            full
            label="Resume or profile file (PDF, TeX, TXT, Markdown or Rolelane JSON)"
          >
            <input
              type="file"
              accept=".pdf,.tex,.txt,.md,.json"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void importResume(file);
              }}
            />
          </Field>
          {field("Full name", "name")}
          {field("Email", "email", "email")}
          <Field full label="Master resume">
            <textarea
              rows={7}
              required
              maxLength={32000}
              value={draft.cv}
              onChange={(event) => update({ cv: event.target.value })}
            />
          </Field>
          <Field full label="Resume format">
            <select
              value={draft.layout ?? "standard"}
              onChange={(event) =>
                update({
                  layout:
                    event.target.value === "letter-v1"
                      ? "letter-v1"
                      : "standard",
                })
              }
            >
              <option value="standard">Standard text</option>
              <option value="letter-v1">Overleaf Letter / 10 pt</option>
            </select>
          </Field>
        </div>
        <details>
          <summary>Contact details for documents and autofill</summary>
          <div className="form-grid py-3">
            {field("First name", "firstName")}
            {field("Last name", "lastName")}
            {field("Phone", "phone", "tel")}
            {field("Current city", "location")}
            {field("LinkedIn and GitHub URLs", "links")}
            {field("Portfolio URL", "portfolio", "url")}
          </div>
        </details>
        {error && (
          <p role="alert" className="warning">
            {error}
          </p>
        )}
        {desk.profile && (
          <small>
            Updating the profile replaces existing drafts in this tab.
          </small>
        )}
        <CheckField
          checked={auto}
          onChange={setAuto}
          label="Prepare drafts automatically for my active agent's review queue."
        />
        <CheckField
          checked={confirmed}
          onChange={setConfirmed}
          label="I checked the contact details and confirm these resume facts."
        />
        <div className="actions end">
          {desk.profile && (
            <IconButton
              label="Clear profile and drafts"
              icon={Trash2}
              onClick={() => desk.confirm()}
            />
          )}
          <Button
            icon={Download}
            disabled={!valid || !confirmed || busy}
            onClick={() =>
              saveBlob(
                "rolelane-profile-private.json",
                JSON.stringify({ rolelaneProfile: 1, profile: draft }),
                "application/json",
              )
            }
          >
            Export profile
          </Button>
          <Button
            primary
            icon={Check}
            submit
            loading={busy}
            disabled={!valid || !confirmed}
          >
            Use profile
          </Button>
        </div>
      </form>
    </LocalDialog>
  );
}

export function DeskDialogs({
  desk,
  applied,
}: {
  desk: ApplicationDesk;
  applied: boolean;
}) {
  if (desk.editing || (desk.target && !desk.profile))
    return <ProfileEditor desk={desk} />;
  if (!desk.target) return null;
  const draft = desk.drafts[desk.target];
  return (
    <LocalDialog title="Application kit" wide close={() => desk.open("")}>
      {!draft && desk.current && (
        <h3>
          {desk.current.title} / {desk.current.company}
        </h3>
      )}
      {!desk.current ? (
        <p>The job is no longer listed.</p>
      ) : desk.errors[desk.target] ? (
        <>
          <p role="alert" className="warning">
            {desk.errors[desk.target]}
          </p>
          <div className="actions">
            <Button onClick={desk.retry}>Retry</Button>
            <Button icon={FileText} onClick={() => desk.edit(true)}>
              Edit profile
            </Button>
          </div>
        </>
      ) : !draft ? (
        <p role="status">
          Checking the employer listing and preparing materials...
        </p>
      ) : (
        <ReviewStudio
          key={desk.target}
          draft={draft}
          current={desk.current}
          profile={desk.profile!}
          update={desk.update}
          retry={desk.retry}
          applied={applied}
        />
      )}
    </LocalDialog>
  );
}
