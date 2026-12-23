import { randomUUID } from "node:crypto";
import { checkQuestions, postingTerms } from "../domain/application.ts";
import type { Command } from "../domain/commands.ts";
import { evaluate, sensitive } from "../domain/evaluation.ts";
import { applicationText, blocks, unsupported } from "../domain/materials.ts";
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
  type Workspace,
} from "../domain/workspace.ts";
import { inspect, pageLimits, pdf } from "./documents.ts";
import { targetedLetter } from "./letter.ts";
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

export { blocks, unsupported };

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
