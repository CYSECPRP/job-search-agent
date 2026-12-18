import { evaluate, literal, sensitive, warnings } from "./evaluation.ts";
import {
  addEvent,
  day,
  followUp,
  iso,
  outcomes,
  Problem,
  type Job,
  type Posting,
  type Kit,
  type Question,
  type Stage,
  type Workspace,
} from "./workspace.ts";

export const countAnswer = (field: Question) =>
  field.unit === "characters"
    ? field.answer.length
    : field.answer.trim().split(/\s+/).filter(Boolean).length;
export const hasApplied = (job: Job) =>
  job.events.some(
    (event) => event.type === "stage" && event.stage === "Applied",
  );
export const pending = (job: Job) =>
  !!job.submission && job.submission.state !== "failed" && !hasApplied(job);

export function inboxStage(job: Job) {
  if (job.stage === "Hidden" || hasApplied(job)) return;
  if (pending(job) || job.automation?.state === "review")
    return "Needs attention";
  if (job.automation?.state === "queued") return "Preparing";
  if (job.stage === "Drafted" || job.stage === "Ready") return "For review";
}

export function questionFields(prompts: string[]): Question[] {
  return prompts
    .map((line) => {
      const prompt = line.replace(/\s+/g, " ").trim().slice(0, 250);
      const cap = prompt.match(
        /(?:max(?:imum)?(?: of)?|up to|within|limit(?: of)?|at most|no more than)\s*:?\s*(\d{1,5})\s*(words?|characters?)\b/i,
      );
      const limit = cap && Number(cap[1]) <= 10000 ? Number(cap[1]) : 0;
      return {
        prompt,
        limit,
        unit: cap?.[2].toLowerCase().startsWith("word")
          ? ("words" as const)
          : ("characters" as const),
        answer: "",
        required: /\*\s*$|\brequired\b/i.test(prompt),
      };
    })
    .filter((field) => field.prompt);
}

const promptKey = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[?: *]+$/, "");

export function answerHistory(workspace: Workspace, job: Job, field: Question) {
  const prompt = promptKey(field.prompt);
  if (
    workspace.sample ||
    !workspace.profile.confirmed ||
    field.answer ||
    hasApplied(job) ||
    pending(job) ||
    sensitive(prompt) ||
    warnings(prompt).length ||
    !/^(?:describe |tell us about |share |give (?:us )?an example )/.test(
      prompt,
    ) ||
    !/\b(project|challenge|teamwork|experience|achievement|problem|skill|example)\b/.test(
      prompt,
    ) ||
    /\b(company|employer|our|this role|this job|this position|references?|contact|address)\b/.test(
      prompt,
    )
  )
    return [];

  const matches: {
    company: string;
    title: string;
    created: string;
    answer: string;
  }[] = [];
  for (const previous of workspace.jobs) {
    if (
      previous.id === job.id ||
      !previous.submittedKit ||
      !hasApplied(previous) ||
      previous.source === "Sample" ||
      previous.source === "Telegram" ||
      previous.viaTelegram
    )
      continue;
    const kit = previous.kits.find((item) => item.id === previous.submittedKit);
    if (!kit || kit.profileVersion !== workspace.profileVersion) continue;
    const entries = kit.docs.questions.filter(
      (item) => promptKey(item.prompt) === prompt,
    );
    if (entries.length !== 1) continue;
    const answer = entries[0].answer.trim();
    const { company, title } = kit.posting ?? previous;
    if (
      !answer ||
      sensitive(answer) ||
      warnings(answer).length ||
      /@|https?:|\bwww\.|\d(?:[ ().+-]*\d){7,}|\b(your company|your team|this role|this position)\b/i.test(
        answer,
      ) ||
      literal(answer, company) ||
      literal(answer, title) ||
      (field.limit && countAnswer({ ...field, answer }) > field.limit)
    )
      continue;
    matches.push({ company, title, created: kit.created, answer });
  }
  const unique = new Set<string>();
  return matches
    .sort((left, right) => right.created.localeCompare(left.created))
    .filter(({ answer }) => {
      if (unique.has(answer)) return false;
      unique.add(answer);
      return true;
    })
    .slice(0, 3);
}

export function checkQuestions(original: Question[], edited: Question[]) {
  const remaining = [...edited];
  for (const field of original.filter((item) => item.required)) {
    const index = remaining.findIndex(
      (item) =>
        item.prompt === field.prompt &&
        item.required &&
        (!field.limit ||
          (item.limit === field.limit && item.unit === field.unit)),
    );
    if (index < 0)
      throw new Problem(
        "A required employer question or limit changed. Restore it before continuing.",
      );
    remaining.splice(index, 1);
  }
}

export function postingTerms(job: Posting) {
  return JSON.stringify([
    job.title,
    job.company,
    job.location,
    job.mode,
    job.type,
    job.salary,
    job.deadline,
    job.url,
    job.applyUrl,
    job.questions.map((item) => [
      item.prompt,
      item.required,
      item.limit,
      item.unit,
    ]),
  ]);
}

export function staleKit(workspace: Workspace, job: Job, kit: Kit) {
  return (
    kit.profileVersion !== workspace.profileVersion ||
    kit.description !== job.description ||
    (kit.posting !== undefined && kit.posting.formUrl !== job.formUrl) ||
    (kit.conditions !== undefined && kit.conditions !== postingTerms(job))
  );
}

export function preflight(workspace: Workspace, job: Job, kit: Kit) {
  const fit = evaluate(job, workspace.profile, workspace.preferences);
  const reasons = [...fit.conflicts, ...fit.flags];
  if (job.missingSince || job.incomplete)
    reasons.push("Recheck the original employer posting before proceeding.");
  if (
    (["Telegram", "Career-Ops Map", "LinkedIn alert", "Imported"].includes(
      job.source,
    ) ||
      job.viaTelegram ||
      job.formUrl) &&
    !job.verifiedAt
  )
    reasons.push("Verify the employer and application destination first.");
  if (job.source === "Sample" || workspace.sample)
    reasons.push("Sample workspace: sending is off.");
  if (staleKit(workspace, job, kit) || job.kits[0]?.id !== kit.id)
    reasons.push(
      "Your profile, posting or kit changed. Rebuild before sending.",
    );
  if (!workspace.profile.confirmed) reasons.push("Confirm your profile.");
  if (job.stage !== "Ready")
    reasons.push("Review and finalize the draft first.");
  if (hasApplied(job) || pending(job))
    reasons.push("An application or unresolved send already exists.");
  if (fit.checks.some((check) => check.includes("eligibility unconfirmed")))
    reasons.push("Confirm location eligibility with the employer first.");
  const { docs } = kit;
  try {
    checkQuestions(job.questions, docs.questions);
  } catch {
    reasons.push("Required employer questions changed. Rebuild this kit.");
  }
  const reports = [
    kit.audit[docs.attach],
    ...(docs.includeLetter ? [kit.audit["Cover letter"]] : []),
  ];
  if (reports.some((report) => report.checks.some((check) => !check.pass)))
    reasons.push("Resolve the PDF verification issues.");
  if (
    docs.questions.some(
      (field) =>
        (field.required && !field.answer.trim()) ||
        (field.limit && countAnswer(field) > field.limit),
    )
  )
    reasons.push("Complete required answers and resolve length warnings.");
  return reasons;
}

export function changeStage(
  job: Job,
  stage: Stage,
  date: string,
  note: string,
  confirm: boolean,
) {
  if (!date || date > iso(Date.now() + day).slice(0, 10))
    throw new Problem("Choose an actual event date.");
  if (["New", "Ready", "Drafted", "Saved"].includes(stage))
    throw new Problem("Use the relevant workflow action instead.");
  if (pending(job) && stage !== "Applied")
    throw new Problem(
      "Reconcile this email in your mailbox before closing the application.",
    );
  if (outcomes.includes(job.stage) && stage !== job.stage)
    throw new Problem(
      "This application is closed. Start a separate record to reapply.",
    );
  if (stage === "Applied") {
    if (!confirm || hasApplied(job))
      throw new Problem("Confirm an actual submission once.");
    job.submittedKit = pending(job) ? job.submission?.kit : job.kits[0]?.id;
  } else if (stage !== "Hidden" && !hasApplied(job))
    throw new Problem("Record the actual application date first.");
  if (stage === "Hidden" && hasApplied(job))
    throw new Problem("Use Withdrawn to close an application.");
  job.stage = stage;
  addEvent(job, "stage", note || stage, `${date}T12:00:00.000Z`);
}

export function recordFollowUp(job: Job, workspace: Workspace) {
  const due = followUp(job, workspace.preferences.followDays);
  if (!due || due > Date.now()) throw new Problem("No follow-up is due.");
  addEvent(job, "followup", "Follow-up sent manually");
}
