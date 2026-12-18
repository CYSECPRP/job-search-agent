import { randomUUID } from "node:crypto";
import { checkQuestions, postingTerms } from "../domain/application.ts";
import type { Command } from "../domain/commands.ts";
import {
  candidateFacts,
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
  type Template,
  type Workspace,
} from "../domain/workspace.ts";
import { inspect, pageLimits, pdf } from "./documents.ts";
import { headings, targetedLetter } from "./letter.ts";
import { renderLetter } from "./render.ts";
import { readDocument, stageDocument } from "./store.ts";
import {
  independentReview,
  aiSettings,
  minimize,
  modelBudget,
  rankEvidence,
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
  for (const raw of evidenceLines(clean(candidateFacts(profile)))) {
    const line = raw.trim().replace(/^#+\s*/, "");
    if (!line) {
      current = undefined;
      continue;
    }
    if (sectionName.test(line) || headings.includes(line)) {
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
    ...evidenceLines(candidateFacts(profile)),
    profile.name,
    profile.location,
    profile.phone,
    profile.email,
    profile.links,
  ].join("\n");
  const claims = text
    .replaceAll(`${job.title} at ${job.company}`, "")
    .replaceAll(`${job.title} position at ${job.company}`, "")
    .replaceAll(`Application: ${job.title} - ${profile.name}`, "")
    .replace(/^Product, Research & Technical Skills$/gim, "");
  const skills = new Set(termsIn(facts));
  const numbers = (value: string) => value.match(/\b\d+(?:[.,]\d+)*%?/g) ?? [];
  const known = new Set(numbers(facts));
  return [
    ...new Set([
      ...termsIn(claims).filter((term) => !skills.has(term)),
      ...numbers(claims).filter((number) => !known.has(number)),
    ]),
  ];
}

function applicationText(
  job: Job,
  profile: Profile,
  fit: Fit,
  content: ReturnType<typeof blocks>,
  plan?: DraftPlan,
  template?: Template,
) {
  const indices = [
    ...new Set([...(plan?.order ?? []), ...content.keys()]),
  ].filter((index) => index >= 0 && index < content.length);
  const ranked = indices.map((index) => content[index]);
  if (template && template.priority !== "Best evidence") {
    const preferred = (section: string) =>
      Number(section.toLowerCase().includes(template.priority.toLowerCase()));
    ranked.sort(
      (left, right) => preferred(right.section) - preferred(left.section),
    );
  }
  const skillLine = fit.matched.map((term) => term.skill).join(", ");
  const fields: Record<string, string> = {
    role: job.title,
    company: job.company,
    name: profile.name,
    skills: skillLine,
  };
  const fill = (text: string) =>
    text
      .replace(/\{\{(\w+)\}\}/g, (_token, key) => fields[key] ?? "")
      .replace(/\n{3,}/g, "\n\n");
  const contact = [
    profile.name,
    [profile.location, profile.phone, profile.email]
      .filter(Boolean)
      .join(" | "),
  ].join("\n");
  const header = [
    contact,
    profile.links,
    `Target: ${template ? fill(template.headline) : `${job.title} at ${job.company}`}`,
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
  Object.assign(fields, { interest, example, contribution });
  const details = new Map([
    ["full name", profile.name],
    ["name", profile.name],
    ["first name", profile.firstName ?? ""],
    ["last name", profile.lastName ?? ""],
    ["portfolio", profile.portfolio ?? ""],
    ["portfolio url", profile.portfolio ?? ""],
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
    letter: [
      contact,
      template ? fill(template.cover) : paragraphs.join("\n\n"),
    ].join("\n\n"),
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
  background = false,
  angle?: Extract<Command, { action: "draft" }>["angle"],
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
  if (job.incomplete)
    throw new Problem("Add the original employer description before drafting.");
  if (
    job.source === "Telegram" &&
    (job.title === "Role unconfirmed" || job.company === "Employer unconfirmed")
  )
    throw new Problem(
      "Confirm the employer and role in Posting changes before drafting.",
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
  let proposed: DraftPlan | undefined;
  if (
    aiOwner &&
    !edits &&
    job.source !== "Telegram" &&
    !job.viaTelegram &&
    (!background ||
      (preferences.freeAI &&
        (preferences.rankingProvider ?? "Workers AI Free") ===
          aiSettings().provider))
  ) {
    try {
      const request = await modelBudget(aiOwner, background ? 1 : 3);
      const result = await (background ? rankEvidence : independentReview)(
        request,
        {
          evidence: content
            .slice(0, 14)
            .map((block) => minimize(block.text, profile.name).slice(0, 700)),
          role: job.title,
          employer: job.company,
          language: profile.language,
          voice: minimize(profile.voice, profile.name),
          officialExcerpts: context?.excerpts.map((line) =>
            minimize(line).slice(0, 400),
          ),
          posting: minimize(job.description).slice(0, 6500),
          questions: job.questions
            .map((item) =>
              sensitive(item.prompt)
                ? "[leave empty]"
                : minimize(item.prompt, profile.name),
            )
            .slice(0, 12),
        },
      );
      const { order, summary, interest, contribution, answers } =
        result.revised;
      const claims = [
        summary,
        interest,
        contribution,
        ...answers.map((answer) => answer.text),
      ].join("\n");
      if (
        !order.length ||
        order.some((index) => index >= content.length) ||
        unsupported(claims, profile, job).length
      )
        throw new Error();
      plan = {
        order,
        summary: "",
        interest: "",
        contribution: "",
        answers: [],
      };
      feedback.push(...result.feedback.map((item) => `AI review: ${item}`));
      if (!background) proposed = result.revised;
    } catch {
      feedback.push(
        "Free AI unavailable or unverified. Kept the evidence-based draft.",
      );
    }
  }
  let template = workspace.templates?.find(
    (item) => item.name === workspace.activeTemplate,
  );
  if (template) {
    const fixed = [template.headline, template.cover]
      .join("\n")
      .replace(/\{\{\w+\}\}/g, "");
    if (unsupported(fixed, profile, job).length) {
      feedback.push(
        "Template contained unverified claims. Used the default wording instead.",
      );
      template = undefined;
    }
  }
  const prepared = applicationText(job, profile, fit, content, plan, template);
  const priority = (plan?.order ?? []).map((index) => content[index].text);
  const evidenceRank = (line: string) => {
    const position = priority.findIndex((block) => block.includes(line));
    return position < 0 ? priority.length : position;
  };
  const rankedFit = {
    ...fit,
    matched: [...fit.matched].sort(
      (left, right) =>
        evidenceRank(left.evidence) - evidenceRank(right.evidence),
    ),
  };
  const letterText = (density: number) =>
    targetedLetter(profile, job, rankedFit, density);
  const docs = documentsSchema.parse(
    edits ?? {
      Resume:
        profile.layout === "letter-v1"
          ? letterText(0)
          : prepared.makeDocument(2850),
      CV: prepared.makeDocument(5800),
      "Cover letter": prepared.letter,
      subject: `Application: ${job.title} - ${profile.name}`.slice(0, 250),
      body: prepared.body,
      questions: prepared.questions,
      style: template?.style ?? preferences.style,
      attach: "Resume",
      includeLetter: true,
    },
  );
  if (angle && !edits) {
    const personalized = [angle.why, angle.problem, angle.approach]
      .filter(Boolean)
      .join("\n\n");
    if (personalized && unsupported(personalized, profile, job).length)
      throw new Problem(
        "Check unsupported skills or numbers in your cover letter details.",
      );
    const paragraphs = docs["Cover letter"].split("\n\n");
    if (
      angle.tone === "Conversational" &&
      paragraphs[1] === "Dear Hiring Manager,"
    )
      paragraphs[1] = "Hello hiring team,";
    if (angle.tone === "Formal")
      paragraphs[paragraphs.length - 1] = paragraphs
        .at(-1)!
        .replace("Best regards,", "Yours sincerely,");
    if (personalized)
      paragraphs.splice(Math.min(3, paragraphs.length - 1), 0, personalized);
    docs["Cover letter"] = paragraphs.join("\n\n");
    documentsSchema.parse(docs);
  }
  const audit = {} as Record<DocumentKind, Audit>;
  const terms = fit.requirements.map((term) => term.skill);
  let rendered: Awaited<ReturnType<typeof renderLetter>> | undefined;
  for (const kind of formats) {
    if (kind === "Resume" && profile.layout === "letter-v1") {
      for (let density = 0; density <= 3; density++) {
        if (density) docs.Resume = letterText(density);
        rendered = await renderLetter(
          docs.Resume,
          profile,
          terms,
          fit.matched.map((item) => item.skill),
          created,
        );
        if (edits || !rendered.overflow) break;
      }
      if (!rendered || rendered.overflow)
        throw new Problem(
          "This Letter resume overflows. Shorten the longest entries and retry.",
        );
      audit.Resume = rendered.audit;
      if (rendered.letter.engine !== "pdfLaTeX")
        feedback.push(
          "Letter preview only. Download the Overleaf source or configure pdfLaTeX before sending.",
        );
      continue;
    }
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
  for (const kind of formats) {
    const checks = audit[kind];
    const unsupportedTerms = checks.covered.filter((term) =>
      gaps.includes(term),
    );
    if (unsupportedTerms.length) {
      checks.unsupportedTerms = unsupportedTerms;
      checks.covered = checks.covered.filter((term) => !gaps.includes(term));
      checks.missing = terms.filter((term) => !checks.covered.includes(term));
    }
    if (edits) {
      const unverifiable = unsupported(docs[kind], profile, job);
      if (unverifiable.length) {
        checks.checks.push({
          label: "New skills and metrics verified",
          pass: false,
        });
        feedback.push(
          `${kind}: check unverified text (${unverifiable.join(", ")}).`,
        );
      }
    }
  }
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
  const suggestions: NonNullable<Kit["suggestions"]> = [];
  if (proposed) {
    const summary = proposed.summary.trim().replace(/\s+/g, " ");
    if (summary) {
      const text = rendered
        ? docs.Resume.replace(
            /(\nSummary\n)[^\n]+/,
            (_line, heading) => heading + summary,
          )
        : docs.Resume.replace(
            /^(Target: .*?)$/m,
            (line) => `${line}\n${summary}`,
          );
      if (text !== docs.Resume)
        suggestions.push({ target: "Resume", label: "Role summary", text });
    }
    if (proposed.interest.trim() && proposed.contribution.trim()) {
      const text = applicationText(
        job,
        profile,
        fit,
        content,
        proposed,
        template,
      ).letter;
      suggestions.push({
        target: "Cover letter",
        label: "Reviewed opening and contribution",
        text,
      });
    }
    for (const answer of proposed.answers) {
      const question = docs.questions[answer.index];
      if (
        !question ||
        !answer.text.trim() ||
        sensitive(question.prompt) ||
        !/\b(?:why|describe|motivation|interest|project|example|challenge|teamwork|strengths?)\b/i.test(
          question.prompt,
        )
      )
        continue;
      suggestions.push({
        target: answer.index,
        label: question.prompt,
        text: answer.text.trim(),
      });
    }
  }
  const kit: Kit = {
    conditions: postingTerms(job),
    posting: {
      company: job.company,
      title: job.title,
      url: job.url,
      applyUrl: job.applyUrl,
      formUrl: job.formUrl,
      published: job.published,
      source: job.source,
    },
    fitAtDraft: {
      score: fit.score,
      coverage: fit.coverage,
      missing: gaps,
      checked: created,
    },
    template: edits ? job.kits[0]?.template : template?.name,
    suggestions,
    docs,
    audit,
    letter: rendered?.letter,
    id: randomUUID(),
    profileVersion: workspace.profileVersion,
    description: job.description,
    created,
    feedback,
    evidence,
    engine: edits
      ? "Edited"
      : plan
        ? background
          ? "Free AI ranking"
          : "AI + review"
        : "Local tailoring",
  };
  if (rendered) stageDocument(kit, rendered.bytes);
  return kit;
}

export function kitPdf(owner: string, kit: Kit, kind: DocumentKind) {
  return kind === "Resume" && kit.letter
    ? readDocument(owner, kit.letter.digest)
    : pdf(kit.docs[kind], kit.docs.style, kit.created);
}
