import { countAnswer } from "./application.ts";
import { coaching } from "./coach.ts";
import { evaluate, sensitive, warnings } from "./evaluation.ts";
import { contactFields, type FormPacket } from "./forms.ts";
import { applicationText, blocks, unsupported } from "./materials.ts";
import { captureSchema, validOpening, type RoleDetail } from "./public-jobs.ts";
import { sourceFor } from "./public-sources.ts";
import {
  emptyWorkspace,
  newJob,
  Problem,
  profileSchema,
  type Profile,
} from "./workspace.ts";
import { letterTex, targetedLetter } from "../server/letter.ts";

function usable(detail: RoleDetail) {
  if (!detail.job.captured) return validOpening(detail.job);
  return (
    /^manual-\d+$/.test(detail.job.key) &&
    detail.job.captured.description === detail.description &&
    captureSchema.safeParse({ ...detail.job, description: detail.description })
      .success
  );
}

export function assessOpening(detail: RoleDetail, profile: Profile) {
  const { job: item, description, questions } = detail;
  const job = newJob({
    id: item.key,
    company: item.company,
    title: item.title,
    url: item.url,
    location: item.location,
    mode: item.mode || "Unspecified",
    type: item.contract ?? (item.level || "Unspecified"),
    description,
    deadline: item.deadline,
    published: item.posted,
    salary: "",
    source: item.captured
      ? "Manual"
      : (sourceFor(item.origin?.board)?.provider ?? "Greenhouse"),
    added: new Date().toISOString(),
    checked: item.captured ? undefined : new Date().toISOString(),
    questions,
  });
  const preferences = emptyWorkspace().preferences;
  const fit = evaluate(job, profile, {
    ...preferences,
    places: "",
    remoteIndia: false,
    roles: "",
    types: [],
    modes: [],
  });
  return { job, fit };
}

export function applicationDraft(detail: RoleDetail, profile: Profile) {
  const { job: item, description, questions } = detail;
  if (!usable(detail) || description.trim().length < 30)
    throw new Problem("The employer listing could not be confirmed.");
  if (
    !profileSchema.safeParse(profile).success ||
    !profile.confirmed ||
    !profile.name ||
    !profile.email ||
    profile.cv.trim().length < 25
  )
    throw new Problem(
      "Review your name, email and master resume before preparing a draft.",
    );
  const { job, fit } = assessOpening(detail, profile);
  const issues = [
    ...fit.flags,
    ...fit.conflicts,
    ...questions.flatMap((field) => warnings(field.prompt)),
  ];
  if (issues.length) throw new Problem(issues[0]);
  const facts = blocks(profile, fit);
  if (!facts.length)
    throw new Problem(
      "Add verified experience, education or projects to your resume.",
    );
  const prepared = applicationText(job, profile, fit, facts);
  const advice = coaching(job, fit, profile.name);
  const docs = {
    Resume:
      profile.layout === "letter-v1"
        ? targetedLetter(profile, job, fit)
        : prepared.makeDocument(2850),
    CV: prepared.makeDocument(5800),
    "Cover letter": prepared.letter,
    Email: prepared.body,
  };
  const contact = contactFields(profile);
  const links = new Map([
    ["linkedin profile", contact.linkedin],
    ["linkedin url", contact.linkedin],
    ["github", contact.github],
    ["github url", contact.github],
    ["website", contact.portfolio],
    ["portfolio", contact.portfolio],
    ["portfolio url", contact.portfolio],
  ]);
  const answers = prepared.questions.map((field) => {
    const prompt = field.prompt.toLowerCase().replace(/[?: *]+$/, "");
    const text =
      links.get(prompt) ??
      (/^(?:why (?:this|do you want|are you interested)|motivation|what interests you)/.test(
        prompt,
      )
        ? field.answer
        : "");
    return { ...field, answer: sensitive(prompt) ? "" : text };
  });
  return { job, fit, docs, answers, advice, updated: item.updated };
}

export type LocalDraft = ReturnType<typeof applicationDraft>;
export type Material = keyof LocalDraft["docs"];

export function assertCurrent(draft: LocalDraft, latest: RoleDetail | null) {
  const { job } = draft;
  if (
    !latest ||
    !usable(latest) ||
    latest.job.key !== job.id ||
    latest.job.url !== job.url ||
    latest.job.title !== job.title ||
    latest.job.company !== job.company ||
    latest.job.location !== job.location ||
    latest.job.updated !== draft.updated ||
    latest.job.deadline !== job.deadline ||
    latest.description !== job.description ||
    JSON.stringify(latest.questions) !== JSON.stringify(job.questions) ||
    (job.deadline && job.deadline < new Date().toISOString().slice(0, 10))
  )
    throw new Problem(
      "The posting changed or closed. Regenerate and review the kit before continuing.",
    );
}

export function reviewedFields(
  draft: LocalDraft,
  profile: Profile,
  answers: boolean,
) {
  const fields: Record<string, string> = Object.fromEntries(
    Object.entries(contactFields(profile)).filter(([, value]) => value),
  );
  const permitted: NonNullable<FormPacket["answers"]> = [];
  if (answers) {
    for (const field of draft.answers) {
      const prompt = field.prompt
        .trim()
        .toLowerCase()
        .replace(/[?: *]+$/, "");
      if (
        !field.answer.trim() ||
        sensitive(prompt) ||
        sensitive(field.answer) ||
        warnings(field.answer).length ||
        (field.limit && countAnswer(field) > field.limit) ||
        unsupported(field.answer, profile, draft.job).length
      )
        continue;
      if (
        /^(?:why |describe |tell us about |what interests |what attracted |how would you |share an example )/.test(
          prompt,
        )
      )
        permitted.push({ prompt, value: field.answer });
    }
  }
  return { fields, answers: permitted };
}

export function publicPacket(
  draft: LocalDraft,
  profile: Profile,
  latest: RoleDetail | null,
  includeAnswers: boolean,
  confirmed: boolean,
): FormPacket {
  if (!confirmed || !profile.confirmed)
    throw new Problem("Confirm this application and destination first.");
  if (latest?.job.origin || draft.job.id.startsWith("index-"))
    throw new Problem("This source is not approved for form assistance.");
  if (draft.job.source !== "Greenhouse" || latest?.job.captured)
    throw new Problem("Manual listings cannot stage form fields.");
  assertCurrent(draft, latest);
  const issues = draftIssues(draft, profile);
  if (issues.length) throw new Problem(issues.join(" "));
  return {
    ...reviewedFields(draft, profile, includeAnswers),
    target: draft.job.url,
    version: draft.job.id,
    expires: Date.now() + 300000,
  };
}

export function draftIssues(draft: LocalDraft, profile: Profile) {
  const issues: string[] = [];
  const text = Object.values(draft.docs);
  if (text.some((value) => !value.trim()))
    issues.push("Restore the empty documents.");
  const unknown = unsupported(
    [...text, ...draft.answers.map((field) => field.answer)].join("\n"),
    profile,
    draft.job,
  );
  if (unknown.length)
    issues.push(`Check unsupported claims: ${unknown.join(", ")}.`);
  if (
    draft.answers.some(
      (field) => field.limit && countAnswer(field) > field.limit,
    )
  )
    issues.push("Shorten answers that exceed the employer's limit.");
  return issues;
}

export function draftFiles(draft: LocalDraft, profile: Profile) {
  const issues = draftIssues(draft, profile);
  if (issues.length) throw new Problem(issues.join(" "));
  const content: Record<string, string> = {
    "Resume.txt": draft.docs.Resume,
    "CV.txt": draft.docs.CV,
    "Cover-letter.txt": draft.docs["Cover letter"],
    "Email.txt": draft.docs.Email,
    "Answers.txt": draft.answers
      .map(
        (answer) =>
          `${answer.prompt}\n${!sensitive(answer.prompt) && answer.answer ? answer.answer : "[Complete on employer site]"}`,
      )
      .join("\n\n"),
    "Job.txt": `${draft.job.title} at ${draft.job.company}\n${draft.job.url}\n\n${draft.job.description}`,
    "Interview.txt": [draft.advice.plan, ...draft.advice.questions].join(
      "\n\n",
    ),
  };
  if (profile.layout === "letter-v1")
    content["Resume.tex"] = letterTex(
      draft.docs.Resume,
      profile,
      draft.fit.matched.map((term) => term.skill),
    );
  return content;
}
