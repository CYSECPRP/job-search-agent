import { z } from "zod";
import {
  candidateFacts,
  evidenceLines,
  literal,
  termsIn,
} from "./evaluation.ts";
import {
  split,
  contactSchema,
  day,
  type Contact,
  type Job,
  type Profile,
  type Workspace,
} from "./workspace.ts";
import { benchmark, money, payRange } from "./compensation.ts";
import type { Fit } from "./evaluation.ts";

const groups = [
  [
    "Experience and education",
    /years? (?:of )?(?:industry |professional |relevant )?experience|degree|graduat|bachelor|master.s|certifi(?:ed|cation)|\d+\+? years?/i,
  ],
  [
    "Eligibility",
    /work permit|eligible to work|authori[sz]ed|authori[sz]ation|sponsor|visa|citizen|residen(?:ce|t)|right to work/i,
  ],
  [
    "Language",
    /fluency|fluent|proficiency in|native speaker|professional (?:english|language)/i,
  ],
  [
    "Working conditions",
    /shift|on.call|weekend|travel|relocat|temporary|fixed.term|contract|hybrid|in.office/i,
  ],
  [
    "Availability",
    /start date|start (?:in|before|by)|joining|notice period|availab(?:le|ility)/i,
  ],
  ["Compensation", /salary|stipend|compensation|lpa|pay range|inr\b|\u20b9/i],
  [
    "Team and culture",
    /team|collaborat|mentor|ownership|autonomy|cross.functional/i,
  ],
] as const;

export function roleReport(job: Job, profile: Profile) {
  const sentences = job.description
    .split(/[\n!?]+|\.\s+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const criteria = groups
    .map(([name, pattern]) => ({
      name,
      excerpts: sentences
        .filter((sentence) => pattern.test(sentence))
        .slice(0, 3),
    }))
    .filter((group) => group.excerpts.length);
  const goals = split(profile.goals).map((goal) => ({
    goal,
    cited: sentences.find((sentence) => literal(sentence, goal)),
  }));
  const skills = new Set(
    termsIn(evidenceLines(candidateFacts(profile)).join("\n")),
  );
  const titles = [
    ["Platform Engineer", ["Docker", "CI/CD", "Kubernetes", "Linux", "AWS"]],
    [
      "Cloud Operations Engineer",
      ["AWS", "Azure", "Linux", "Terraform", "GCP"],
    ],
    [
      "Quality Automation Engineer",
      ["Python", "Testing", "Automation", "Java"],
    ],
    ["Frontend Developer", ["TypeScript", "React", "CSS", "JavaScript"]],
    ["Data Analyst", ["SQL", "Tableau", "Power BI", "Python", "Excel"]],
    [
      "Security Analyst",
      [
        "Networking",
        "SIEM",
        "SOC",
        "Incident response",
        "Information security",
      ],
    ],
    [
      "Backend Developer",
      ["REST APIs", "PostgreSQL", "Node.js", "Java", "Python"],
    ],
  ] as const;
  const adjacent = titles
    .map(([title, terms]) => ({
      title,
      matches: terms.filter((term) => skills.has(term)),
    }))
    .filter(
      (item) => item.matches.length >= 2 && !job.title.includes(item.title),
    )
    .sort((left, right) => right.matches.length - left.matches.length);
  return { criteria, goals, adjacent: adjacent.slice(0, 3) };
}

export function companyComparables(workspace: Workspace, job: Job) {
  return workspace.jobs.filter(
    (other) =>
      other.id !== job.id &&
      other.source !== "Sample" &&
      other.company.toLowerCase() === job.company.toLowerCase() &&
      other.stage !== "Hidden",
  );
}

export function publicContacts(text: string, source: string): Contact[] {
  const results: Contact[] = [];
  for (const line of text.split(/\n|(?<=\.)\s+/)) {
    if (
      !/\b(?:recruit(?:er|ing|ment)|contact|hiring|talent|careers|apply|application|questions|team lead)\b/i.test(
        line,
      ) ||
      /privacy|accommodations?|accessibility|unsubscribe/i.test(line)
    )
      continue;
    const role = /hiring manager|team lead/i.test(line)
      ? "Hiring manager"
      : /team member|engineer/i.test(line)
        ? "Team peer"
        : "Recruiter";
    const name = line
      .split(/(?:contact|recruiter|hiring manager|team lead)[:\s-]+/i)[1]
      ?.match(/^([\p{Lu}][\p{L}'-]+(?: [\p{Lu}][\p{L}'-]+){1,2})/u)?.[1];
    for (const email of line.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi) ?? []) {
      const parsed = contactSchema.safeParse({
        role,
        email,
        name: name || email,
        source: source.slice(0, 250),
      });
      if (parsed.success && !results.some((item) => item.email === email))
        results.push(parsed.data);
      if (results.length >= 10) return results;
    }
  }
  return results;
}

export function outreachNote(contact: Contact, job: Job, fit: Fit) {
  const name = contact.name.includes("@")
    ? ""
    : ` ${contact.name.split(" ")[0]}`;
  const topic = fit.matched
    .slice(0, 2)
    .map((term) => term.skill)
    .join(" and ");
  const ask =
    contact.role === "Recruiter"
      ? "Could you share what the team values most in applicants?"
      : contact.role === "Hiring manager"
        ? "Which problem would you most like the new hire to solve?"
        : "Could you tell me about a typical project on your team?";
  return `Hi${name}, I am interested in ${job.title.slice(0, 72)} at ${job.company.slice(0, 55)}.${topic ? ` My experience includes ${topic.slice(0, 60)}.` : ""} ${ask}`.slice(
    0,
    300,
  );
}

export function relatedPostings(workspace: Workspace, job: Job) {
  const tokens = (text: string) =>
    new Set(text.toLowerCase().match(/[\p{L}\p{N}+#]{3,}/gu) ?? []);
  const base = tokens(job.description);
  return companyComparables(workspace, job)
    .flatMap((other) => {
      const compared = tokens(other.description);
      const common = [...compared].filter((term) => base.has(term)).length;
      const ratio = common / Math.max(1, base.size + compared.size - common);
      const sameTitle = other.title.toLowerCase() === job.title.toLowerCase();
      if (!sameTitle && (base.size < 12 || ratio < 0.7)) return [];
      return [{ job: other, similarity: Math.round(100 * ratio), sameTitle }];
    })
    .sort((left, right) => right.similarity - left.similarity);
}

export function decisionBrief(workspace: Workspace, job: Job, fit: Fit) {
  const pay = payRange(job.salary);
  const market = benchmark(
    workspace.rates ?? [],
    job.title,
    job.location.split(",")[0],
    pay?.currency ?? "INR",
  );
  const related = relatedPostings(workspace, job);
  const age = Date.now() - Date.parse(job.checked || job.added);
  const essential = fit.gaps
    .filter((term) => term.basis.startsWith("Required"))
    .map((term) => term.skill);
  const best =
    fit.matched.find((term) => term.evidence.length > 35) ?? fit.matched[0];
  const risks = [...fit.flags, ...fit.conflicts];
  if (job.incomplete) risks.push("Original job description missing");
  if (!job.checked && !job.verifiedAt) risks.push("Source unverified");
  if (related.length)
    risks.push(`${related.length} possible reposts or related openings`);
  if (age > 7 * day) risks.push("Source check older than seven days");
  const level =
    job.title.match(
      /\b(?:junior|internship|intern|graduate|associate|senior|lead|staff|principal)\b/i,
    )?.[0] ?? job.type;
  const regional =
    /\b(?:europe|eu|germany|netherlands|france|spain|sweden|ireland|austria)\b/i.test(
      job.location,
    )
      ? "EU: verify local work rights, gross annual pay, language, relocation, leave and probation."
      : /\b(?:india|bengaluru|pune|hyderabad|chennai|delhi|mumbai)\b/i.test(
            job.location,
          )
        ? "India: distinguish CTC from fixed pay, joining conditions, location, notice and conversion terms."
        : "Confirm the hiring country, currency, work rights and hiring entity.";
  const verdict =
    fit.conflicts.length || job.closed
      ? "Outside preferences"
      : !workspace.profile.confirmed ||
          job.incomplete ||
          fit.flags.length ||
          essential.length
        ? "Review first"
        : fit.score >= 80
          ? "Prioritize"
          : "Compare alternatives";
  const lines = [
    [
      "A / Role",
      `${job.title} at ${job.company} / ${job.location || "location unknown"} / ${job.mode}`,
    ],
    [
      "B / Match",
      `${fit.score}% fit. ${fit.matched.length} of ${fit.requirements.length} recognized skills supported. ${essential.length ? `Missing required evidence: ${essential.join(", ")}.` : ""}`,
    ],
    [
      "C / Level",
      `${level}. ${job.description.match(/\b\d{1,2}(?:\+|\s*(?:-|to)\s*\d{1,2})?\s*(?:years?|yrs?)\b/i)?.[0] ?? "Experience range unspecified"}. ${regional}`,
    ],
    [
      "D / Compensation",
      `${job.salary || "No pay disclosed"}. ${pay ? `Annualized ${money(pay.low, pay.currency)} to ${money(pay.high, pay.currency)}.` : ""} ${market.median ? `Median ${money(market.median, pay?.currency ?? "INR")} from ${market.rows.length} imported comparisons.` : "No matching pay data."}`,
    ],
    [
      "E / Positioning",
      best
        ? `Lead with ${best.skill}: ${best.evidence}`
        : "No confirmed skill example for this role yet.",
    ],
    [
      "F / Interview",
      `How would you apply ${best?.skill || "your experience"} to this role? ${fit.gaps[0] ? `Prepare a learning example for ${fit.gaps[0].skill}.` : "Ask how impact is measured."}`,
    ],
    [
      "G / Posting",
      risks.join(". ") ||
        "No tracked warning. This is not a guarantee of legitimacy.",
    ],
    ["H / Decision", `${verdict}. ${fit.checks.join(". ")}`],
  ];
  return { lines, related, verdict };
}

export const analysisSchema = z.object({
  summary: z.string(),
  requirements: z.array(
    z.object({
      quote: z.string(),
      evidence: z.string(),
      assessment: z.string(),
    }),
  ),
  strategy: z.string(),
  questions: z.array(z.string()),
  redFlags: z.array(z.string()),
});
export type Analysis = z.infer<typeof analysisSchema> & {
  created: string;
  profileVersion: number;
  description: string;
};

export function verifyAnalysis(
  draft: z.infer<typeof analysisSchema>,
  posting: string,
  evidence: string,
) {
  const valid = draft.requirements.filter(
    (item) =>
      item.quote.trim().length > 4 &&
      posting.includes(item.quote) &&
      (!item.evidence ||
        (item.evidence.trim().length > 4 && evidence.includes(item.evidence))),
  );
  return { ...draft, requirements: valid };
}
