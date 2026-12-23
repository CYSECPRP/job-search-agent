import {
  candidateFacts,
  evidenceLines,
  sensitive,
  termsIn,
  type Fit,
} from "./evaluation.ts";
import { Problem, type Job, type Profile, type Template } from "./workspace.ts";
import { headings } from "../server/letter.ts";
import type { DraftPlan } from "../server/model.ts";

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
    profile.portfolio ?? "",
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

export function applicationText(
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
