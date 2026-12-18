import { randomUUID } from "node:crypto";
import { checkQuestions } from "../domain/application.ts";
import {
  evaluate,
  evidenceLines,
  sensitive,
  termsIn,
  type Fit,
} from "../domain/evaluation.ts";
import {
  documentsSchema,
  formats,
  iso,
  Problem,
  type Audit,
  type DocumentKind,
  type Documents,
  type Job,
  type Kit,
  type Profile,
  type Workspace,
} from "../domain/workspace.ts";
import { inspect, pageLimits } from "./documents.ts";
import {
  independentReview,
  minimize,
  modelBudget,
  type DraftPlan,
} from "./model.ts";
import { contextFor, copiedPhrases } from "./research.ts";

const sectionName =
  /^(?:(?:professional|technical|work|relevant|personal|selected|key|career) )?(?:experience|projects|education|certifications|skills|training|achievements|awards|research|publications|languages|summary|profile|interests|qualifications|volunteering)\s*:?$/i;
const clean = (text: string) =>
  text
    .replace(/(\d{4})\s*[\u2013\u2014]\s*/g, "$1-")
    .replace(/^[\u2022\u25cf]\s*/gm, "- ");

export function blocks(profile: Profile, fit: Fit) {
  const groups: { section: string; lines: string[] }[] = [];
  let section = "Highlights";
  let current: (typeof groups)[number] | undefined;
  for (const raw of evidenceLines(clean(profile.cv))) {
    const line = raw.trim().replace(/^#+\s*/, "");
    if (!line) {
      current = undefined;
      continue;
    }
    if (sectionName.test(line)) {
      section = line.replace(/:$/, "");
      current = undefined;
      continue;
    }
    if (
      line === profile.name ||
      (profile.email && line.includes(profile.email) && line.length < 180) ||
      [profile.phone, profile.links, profile.location].includes(line)
    )
      continue;
    if (
      !current ||
      (!/^[-*]/.test(line) &&
        /\b(?:19|20)\d\d\b/.test(line) &&
        line.length < 130)
    ) {
      current = { section, lines: [] };
      groups.push(current);
    }
    current.lines.push(line);
  }
  return groups
    .map((group) => {
      const text = group.lines.join("\n");
      const matches = fit.matched.filter((term) =>
        group.lines.includes(clean(term.evidence.trim())),
      );
      const priority =
        matches.reduce((total, match) => total + (match.optional ? 1 : 2), 0) +
        (/education/i.test(group.section) ? 2 : 0);
      return { text, section: group.section, priority };
    })
    .sort((left, right) => right.priority - left.priority);
}

export function unsupported(text: string, profile: Profile, job: Job) {
  const facts = [
    ...evidenceLines(profile.cv),
    profile.name,
    profile.location,
    profile.phone,
    profile.email,
    profile.links,
    job.title,
    job.company,
  ].join("\n");
  const skills = new Set(termsIn(facts));
  const numbers = (value: string) => value.match(/\b\d+(?:[.,]\d+)*%?/g) ?? [];
  const known = new Set(numbers(facts));
  return [
    ...new Set([
      ...termsIn(text).filter((term) => !skills.has(term)),
      ...numbers(text).filter((number) => !known.has(number)),
    ]),
  ];
}

function applicationText(
  job: Job,
  profile: Profile,
  fit: Fit,
  content: ReturnType<typeof blocks>,
  plan?: DraftPlan,
) {
  const indices = [
    ...new Set([...(plan?.order ?? []), ...content.keys()]),
  ].filter((index) => index >= 0 && index < content.length);
  const ranked = indices.map((index) => content[index]);
  const skillLine = fit.matched.map((term) => term.skill).join(", ");
  const contact = [
    profile.name,
    [profile.location, profile.phone, profile.email]
      .filter(Boolean)
      .join(" | "),
  ].join("\n");
  const header = [
    contact,
    profile.links,
    `Target: ${job.title} at ${job.company}`,
    plan?.summary,
    skillLine && `Relevant skills: ${skillLine}`,
  ]
    .filter(Boolean)
    .join("\n");
  const makeDocument = (max: number) => {
    const sections = new Map<string, string[]>();
    let left = max - header.length;
    for (const block of ranked) {
      let entry = block.text;
      if (entry.length > left && !sections.size) {
        const boundary = Math.max(
          entry.lastIndexOf("\n", left),
          entry.lastIndexOf(". ", left),
        );
        if (boundary > 30) entry = entry.slice(0, boundary + 1).trim();
      }
      if (entry.length > left) continue;
      left -= entry.length + 25;
      const title = block.section.toUpperCase();
      sections.set(title, [...(sections.get(title) ?? []), entry]);
    }
    if (!sections.size)
      throw new Problem(
        "Split your master resume into shorter paragraphs before tailoring.",
      );
    return [
      header,
      ...[...sections].map(([name, items]) => [name, ...items].join("\n")),
    ].join("\n\n");
  };
  const strongest = fit.matched.find(
    (term) =>
      term.evidence.length > 35 &&
      term.evidence.length < 280 &&
      /^(?:[-*]\s*)?(built|created|wrote|led|managed|implemented|developed|designed|improved|automated|delivered|maintained|tested|analyzed|reduced)\b/i.test(
        term.evidence.trim(),
      ),
  );
  const example = strongest
    ? `I ${strongest.evidence
        .trim()
        .replace(/^[-*]\s*/, "")
        .replace(/^./, (char) => char.toLowerCase())
        .replace(/[.]+$/, "")}.`
    : "";
  const focus = fit.matched
    .slice(0, 3)
    .map((term) => term.skill)
    .join(", ");
  const interest =
    plan?.interest ||
    `I am applying for the ${job.title} position at ${job.company}.${focus ? ` The focus on ${focus} is what drew me to this work.` : ""}`;
  const contribution =
    plan?.contribution ||
    `I would welcome the chance to discuss how my experience could support your team${focus ? `, particularly on work involving ${fit.matched[0].skill}` : ""}.`;
  const paragraphs = [
    "Dear Hiring Manager,",
    interest,
    example,
    contribution,
    `Thank you for your consideration.\n\nBest regards,\n${profile.name}`,
  ].filter(Boolean);
  const details = new Map([
    ["full name", profile.name],
    ["name", profile.name],
    ["email", profile.email],
    ["email address", profile.email],
    ["phone", profile.phone],
    ["phone number", profile.phone],
    ["location", profile.location],
    ["current location", profile.location],
  ]);
  const questions = job.questions.map((question, index) => {
    if (sensitive(question.prompt)) return { ...question, answer: "" };
    const key = question.prompt.toLowerCase().replace(/[ *:?]+$/, "");
    if (details.has(key)) return { ...question, answer: details.get(key)! };
    if (
      /^(?:first name|last name|preferred name|address|country|city|zip|postal code|full legal name|linkedin|website|github)/.test(
        key,
      )
    )
      return { ...question, answer: "" };
    const answer =
      plan?.answers.find((item) => item.index === index)?.text ??
      (/why|motivation|interest/i.test(question.prompt) ? interest : "");
    return { ...question, answer };
  });
  return {
    makeDocument,
    questions,
    letter: [contact, ...paragraphs].join("\n\n"),
    body: [
      "Dear Hiring Manager,",
      `Please find my application for ${job.title} at ${job.company} attached.`,
      example,
      `Best regards,\n${profile.name}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}

export async function buildKit(
  workspace: Workspace,
  job: Job,
  aiOwner?: string,
  edits?: Documents,
): Promise<Kit> {
  const { profile, preferences } = workspace;
  if (
    !profile.confirmed ||
    !profile.name ||
    !profile.email ||
    profile.cv.length < 25
  )
    throw new Problem(
      "Confirm your name, email and master resume in Profile first.",
    );
  const fit = evaluate(job, profile, preferences);
  if (fit.flags.length || fit.conflicts.length)
    throw new Problem([...fit.flags, ...fit.conflicts].join(" "));
  if (edits) checkQuestions(job.questions, edits.questions);
  const content = blocks(profile, fit);
  if (!content.length)
    throw new Problem("Include experience or education in your master resume.");
  const created = iso();
  const feedback: string[] = [];
  const context = contextFor(job);
  if (context)
    feedback.push(
      `Employer source: ${context.url} (${context.checked.slice(0, 10)}). Verify any company-specific claims.`,
    );
  else
    feedback.push(
      "No recent independent company source. Check the employer before applying.",
    );
  let plan: DraftPlan | undefined;
  if (aiOwner && !edits) {
    const request = await modelBudget(aiOwner, 3);
    const result = await independentReview(request, {
      evidence: content
        .slice(0, 14)
        .map((block) => minimize(block.text).slice(0, 700)),
      role: job.title,
      employer: job.company,
      language: profile.language,
      voice: profile.voice,
      officialExcerpts: context?.excerpts.map((line) =>
        minimize(line).slice(0, 400),
      ),
      posting: minimize(job.description).slice(0, 6500),
      questions: job.questions
        .map((item) => (sensitive(item.prompt) ? "[leave empty]" : item.prompt))
        .slice(0, 12),
    });
    plan = result.revised;
    feedback.push(...result.feedback);
    const issues = unsupported(
      [
        plan.summary,
        plan.interest,
        plan.contribution,
        ...plan.answers.map((item) => item.text),
      ].join("\n"),
      profile,
      job,
    );
    if (issues.length)
      throw new Problem(
        `AI draft rejected: unsupported details (${issues.join(", ")}). Verify your master resume or use local drafting.`,
      );
  }
  const prepared = applicationText(job, profile, fit, content, plan);
  const docs = documentsSchema.parse(
    edits ?? {
      Resume: prepared.makeDocument(2850),
      CV: prepared.makeDocument(5800),
      "Cover letter": prepared.letter,
      subject: `Application: ${job.title} - ${profile.name}`.slice(0, 250),
      body: prepared.body,
      questions: prepared.questions,
      style: preferences.style,
      attach: "Resume",
      includeLetter: true,
    },
  );
  const audit = {} as Record<DocumentKind, Audit>;
  const terms = fit.requirements.map((term) => term.skill);
  for (const kind of formats) {
    let max = kind === "Resume" ? 2850 : 5800;
    let report = await inspect(
      docs[kind],
      kind,
      docs.style,
      created,
      profile,
      terms,
    );
    while (
      !edits &&
      kind !== "Cover letter" &&
      report.pages > pageLimits[kind] &&
      max > 1200
    ) {
      max -= 350;
      docs[kind] = prepared.makeDocument(max);
      report = await inspect(
        docs[kind],
        kind,
        docs.style,
        created,
        profile,
        terms,
      );
    }
    audit[kind] = report;
    if (report.checks.some((check) => !check.pass))
      feedback.push(`Review ${kind} layout or extracted text before use.`);
  }
  const gaps = fit.gaps.map((term) => term.skill);
  const echo = copiedPhrases(
    [
      docs.Resume,
      docs.CV,
      docs["Cover letter"],
      ...docs.questions.map((field) => field.answer),
    ].join("\n"),
    [job.description, ...(context?.excerpts || [])].join("\n"),
    profile.cv,
  );
  if (echo.length)
    feedback.push(
      `Wording shared with the posting or employer page: ${echo.join("; ")}. Consider rephrasing.`,
    );
  if (gaps.length) feedback.push(`No confirmed evidence: ${gaps.join(", ")}.`);
  if (!edits)
    feedback.push(
      "Prioritized matching experience and preserved original dates and claims.",
    );
  const evidence = fit.matched.map((term) => `${term.skill}: ${term.evidence}`);
  return {
    docs,
    audit,
    id: randomUUID(),
    profileVersion: workspace.profileVersion,
    description: job.description,
    created,
    feedback,
    evidence,
    engine: edits ? "Edited" : plan ? "AI + review" : "Local tailoring",
  };
}
