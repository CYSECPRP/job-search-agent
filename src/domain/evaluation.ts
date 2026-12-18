import { indiaEligibility } from "./eligibility.ts";
import {
  split,
  type Listing,
  type Preferences,
  type Profile,
} from "./workspace.ts";

const aliases: Record<string, string[]> = {
  AWS: ["Amazon Web Services"],
  GCP: ["Google Cloud"],
  Azure: ["Microsoft Azure"],
  JavaScript: ["JS"],
  TypeScript: ["TS"],
  Kubernetes: ["k8s"],
  "CI/CD": ["continuous integration"],
  "Node.js": ["NodeJS"],
  PostgreSQL: ["Postgres"],
  "Machine learning": ["ML"],
  "Information security": ["cybersecurity", "cyber security"],
  "REST APIs": ["REST API", "RESTful"],
  "GitHub Actions": ["Github workflows"],
  "C++": ["cpp"],
  "C#": ["C sharp"],
};
const skills = [
  ...Object.keys(aliases),
  ...split(
    "Python,Java,Go,Rust,SQL,Linux,Bash,PowerShell,Git,Docker,Terraform,Ansible,Cloud security,Networking,SIEM,SOC,IAM,TCP/IP,Splunk,Wireshark,Incident response,Threat detection,Network security,Zero trust,DevOps,Automation,React,Next.js,Angular,Vue,HTML,CSS,Express,Redis,MongoDB,Spring Boot,Django,FastAPI,Flask,GraphQL,Data structures,Algorithms,Distributed systems,System design,Agile,Testing,Unit tests,Cloud computing,Data analysis,Excel,Power BI,Tableau,Pandas,NumPy,TensorFlow,PyTorch,LLMs,AI,NLP,ETL,Spark,Kafka,Salesforce,Jira,Communication,Collaboration,Figma,UX,Design systems,Product management,Technical writing,Project management,Research,Finance,Marketing,Customer support",
  ),
];
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const literal = (text: string, term: string) =>
  new RegExp(
    `(?:^|[^\\p{L}\\p{N}+#])${escape(term)}(?=$|[^\\p{L}\\p{N}+#])`,
    "iu",
  ).test(text);
export const contains = (text: string, term: string) =>
  [term, ...(aliases[term] ?? [])].some((alias) => literal(text, alias));
export const termsIn = (text: string, custom = "") =>
  [...new Set([...skills, ...split(custom).slice(0, 20)])].filter((term) =>
    contains(text, term),
  );
export const sensitive = (text: string) =>
  /visa|sponsor|authori[sz]|citizen|salary|compensation|relocate|gender|ethnic|race\b|disab|veteran|age\b|background check|notice period|consent|certify|attest|work permit|criminal|years of|eligible|legally|identity|religion/i.test(
    text,
  );

export function warnings(text: string) {
  const flags: string[] = [];
  if (
    /[\u200b-\u200f\u202a-\u202e\u2066-\u2069]|ignore (?:the |all )?(?:previous|above|prior)|system prompt|assistant:|<script|do not follow|hidden instruction/i.test(
      text,
    )
  )
    flags.push(
      "Unusual hidden or instruction-like content. Verify the source before continuing.",
    );
  if (
    /registration fee|pay (?:us|a fee)|bank account|security deposit|payment required/i.test(
      text,
    )
  )
    flags.push(
      "The posting mentions money or bank details. Verify directly with the employer.",
    );
  if (
    /no (?:generative )?ai|(?:generative )?ai (?:is )?(?:not (?:allowed|permitted)|prohibited)|do not use (?:generative )?ai/i.test(
      text,
    )
  )
    flags.push(
      "Employer restricts AI assistance. Prepare this application manually.",
    );
  return flags;
}

export function evidenceLines(text: string) {
  const notEvidence =
    /\b(?:no (?:prior |direct |hands-on )?(?:experience|knowledge|exposure|proficiency|familiarity)|not (?:yet )?(?:familiar|experienced|skilled|proficient|certified|used)|never (?:used|worked|learned)|(?:want|hope|plan|aim|would like) to (?:learn|study|use)|interested in learning|currently learning|skills? (?:to learn|gaps?)|lack(?:ing)? (?:experience|knowledge))\b/i;
  return text.split(/\r?\n/).filter((line) => !notEvidence.test(line));
}

export function evaluate(
  job: Listing & { closed?: boolean },
  profile: Profile,
  preferences: Preferences,
  now = Date.now(),
) {
  const full = `${job.title}\n${job.description}`;
  const lines = profile.confirmed ? evidenceLines(profile.cv) : [];
  const requirements = termsIn(full, preferences.keywords).map((skill) => {
    const sentence =
      full.split(/[\n!?]+|\.\s+/).find((line) => contains(line, skill)) ?? "";
    const evidence = lines.find((line) => contains(line, skill)) ?? "";
    return {
      skill,
      sentence,
      evidence,
      optional: /nice to have|bonus|prefer|a plus|desirable/i.test(sentence),
      exact: literal(evidence, skill),
    };
  });
  const matched = requirements.filter((term) => term.evidence);
  const gaps = requirements.filter((term) => !term.evidence);
  const conflicts: string[] = [];
  const checks: string[] = [];
  const places = split(preferences.places);
  const india = preferences.remoteIndia
    ? indiaEligibility(
        job.mode === "Remote" ? `Remote ${job.location}` : job.location,
        job.description,
      )
    : "unconfirmed";
  const placeHit = places.some((place) =>
    preferences.remoteIndia && /^india$/i.test(place)
      ? india === "eligible"
      : literal(job.location, place),
  );
  if (
    preferences.remoteIndia &&
    india === "excluded" &&
    !places.some(
      (place) => !/^india$/i.test(place) && literal(job.location, place),
    )
  )
    conflicts.push("Outside target locations");
  else if (preferences.remoteIndia && india !== "eligible" && !placeHit)
    checks.push("India eligibility unconfirmed");
  else if (places.length && !placeHit)
    (job.location && job.mode !== "Remote" ? conflicts : checks).push(
      "Location does not match",
    );
  if (preferences.modes.length && !preferences.modes.includes(job.mode))
    (job.mode === "Unspecified" ? checks : conflicts).push("Work arrangement");
  if (preferences.types.length && !preferences.types.includes(job.type))
    (job.type === "Unspecified" ? checks : conflicts).push("Employment type");
  if (
    split(preferences.excluded).some(
      (name) => name.toLowerCase() === job.company.toLowerCase(),
    )
  )
    conflicts.push("Excluded company");
  for (const avoid of split(preferences.dealbreakers))
    if (literal(full, avoid)) conflicts.push(`Excluded: ${avoid}`);
  if (
    job.closed ||
    (job.deadline && job.deadline < new Date(now).toISOString().slice(0, 10))
  )
    conflicts.push("Posting closed");
  if (
    /sponsor|work (?:authori[sz]ation|permit)|citizen|right to work/i.test(full)
  )
    checks.push("Check work authorization");
  if (
    /\b\d+\+? (?:years|yrs)|degree required|must have|fluency|fluent in|graduat(?:e|ing) (?:in )?20\d\d/i.test(
      full,
    )
  )
    checks.push("Check mandatory qualifications");
  if (/fixed.term|\d+[- ]month contract/i.test(full))
    checks.push("Fixed-term role");
  if (preferences.salary) {
    const amount = job.salary
      .replaceAll(",", "")
      .match(
        /(?:INR|Rs\.?|\u20b9)\s*(\d+(?:\.\d+)?)(?:\s*(?:-|to)\s*(?:INR|Rs\.?|\u20b9)?\s*(\d+(?:\.\d+)?))?\s*(k|lakh|lpa)?/i,
      );
    if (!amount || !/year|annual|lpa|month/i.test(job.salary))
      checks.push("Pay not comparable");
    else {
      const yearly =
        Number(amount[2] || amount[1]) *
        (/^k$/i.test(amount[3]) ? 1000 : amount[3] ? 100000 : 1) *
        (/month/i.test(job.salary) ? 12 : 1);
      if (yearly < preferences.salary) conflicts.push("Below salary floor");
    }
  }
  const roles = split(preferences.roles);
  const titleMatch =
    !roles.length ||
    roles.some((role) => job.title.toLowerCase().includes(role.toLowerCase()));
  const weight = (terms: typeof requirements) =>
    terms.reduce((sum, term) => sum + (term.optional ? 1 : 2), 0);
  const coverage = requirements.length
    ? weight(matched) / weight(requirements)
    : 0;
  const score =
    profile.confirmed && profile.cv
      ? Math.round(
          coverage * 68 + (titleMatch ? 16 : 0) + (checks.length ? 8 : 16),
        )
      : 0;
  return {
    matched,
    gaps,
    requirements,
    score: conflicts.length ? 0 : score,
    conflicts,
    checks,
    flags: warnings(full),
    titleMatch,
    coverage: Math.round(coverage * 100),
  };
}

export type Fit = ReturnType<typeof evaluate>;
