import { z } from "zod";
import { evidenceLines, literal, termsIn } from "./evaluation.ts";
import { split, type Job, type Profile, type Workspace } from "./workspace.ts";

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
  const skills = new Set(termsIn(evidenceLines(profile.cv).join("\n")));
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
