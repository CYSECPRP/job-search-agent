import { z } from "zod";

export const stages = [
  "New",
  "Saved",
  "Drafted",
  "Ready",
  "Applied",
  "Responded",
  "Assessment",
  "Interview",
  "Offer",
  "Accepted",
  "Declined",
  "Rejected",
  "Withdrawn",
  "No response",
  "Hidden",
] as const;
export type Stage = (typeof stages)[number];
export const outcomes: Stage[] = [
  "Accepted",
  "Declined",
  "Rejected",
  "Withdrawn",
  "No response",
];
export const formats = ["Resume", "CV", "Cover letter"] as const;
export type DocumentKind = (typeof formats)[number];
export const styles = ["Classic", "Compact", "Editorial"] as const;
export const modeOptions = [
  "Remote",
  "Hybrid",
  "On-site",
  "Unspecified",
] as const;
export const contracts = [
  "Internship",
  "Graduate",
  "Full-time",
  "Part-time",
  "Contract",
  "Unspecified",
] as const;
export const sources = [
  "Greenhouse",
  "Lever",
  "Ashby",
  "Workday",
  "SmartRecruiters",
  "Workable",
  "Recruitee",
] as const;
const workdayId = /^[a-z0-9][a-z0-9-]{0,61}\.wd\d{1,3}\.[a-z0-9_-]{1,80}$/i;
export const boardSchema = z
  .object({
    provider: z.enum([...sources, "Portal"]),
    slug: z
      .string()
      .trim()
      .refine(
        (value) => /^[a-zA-Z0-9_-]{1,64}$/.test(value) || workdayId.test(value),
      ),
  })
  .refine(
    (board) => workdayId.test(board.slug) === (board.provider === "Workday"),
  );
export type Board = z.infer<typeof boardSchema>;
export type Employer = { name: string; board: Board; url: string };
const short = z
  .string()
  .trim()
  .max(250)
  .regex(/^[^\r\n\0]*$/);
export const proofSchema = z
  .object({
    title: short.min(1).max(100),
    kind: z.enum(["Project", "Achievement", "Skill", "Interview story"]),
    reference: short.min(1),
    fact: z
      .string()
      .trim()
      .min(5)
      .max(600)
      .regex(/^[^\r\n\0]+$/),
    interview: z.string().trim().max(3200),
    use: z.boolean(),
    confirmed: z.literal(true),
    at: z.iso.datetime(),
  })
  .refine((item) => !item.use || item.kind !== "Interview story");
export type Proof = z.infer<typeof proofSchema>;
export type PublicProject = {
  title: string;
  url: string;
  language: string;
  summary: string;
  updated: string;
};
export const profileSchema = z.object({
  firstName: short.optional(),
  lastName: short.optional(),
  portfolio: z
    .union([
      z.literal(""),
      z
        .url({ protocol: /^https$/ })
        .max(250)
        .refine(
          (value) =>
            URL.canParse(value) &&
            !new URL(value).username &&
            !new URL(value).password,
        ),
    ])
    .optional(),
  proofs: z.array(proofSchema).max(60).optional(),
  name: short,
  email: z.union([z.literal(""), z.email().max(250)]),
  phone: short,
  location: short,
  links: short,
  cv: z.string().trim().max(32000),
  language: short,
  voice: short,
  authorization: short,
  availability: short,
  goals: short,
  source: short,
  confirmed: z.boolean(),
  layout: z.enum(["standard", "letter-v1"]).optional(),
});
export type Profile = z.infer<typeof profileSchema>;
export const mapSearchSchema = z.object({
  query: short
    .min(2)
    .max(100)
    .regex(/^[\p{L}\p{N} .+#/-]+$/u),
  country: z.string().regex(/^[A-Z]{2}$/),
  consent: z.literal(true),
});
export const preferencesSchema = z.object({
  catalog: mapSearchSchema.optional(),
  roles: z.string().trim().max(600),
  places: short,
  excluded: short,
  dealbreakers: short,
  keywords: short,
  salary: z.number().int().min(0).max(99999999),
  remoteIndia: z.boolean(),
  modes: z.array(z.enum(modeOptions)).max(4),
  types: z.array(z.enum(contracts)).max(6),
  minimumFit: z.number().int().min(0).max(100),
  earlyTech: z.boolean().optional(),
  needsSponsor: z.boolean().optional(),
  languages: short.optional(),
  researchBeforeDraft: z.boolean().optional(),
  autoDraft: z.boolean().optional(),
  dailyDraftLimit: z.number().int().min(0).max(100).optional(),
  readExports: z.boolean().optional(),
  freeAI: z.boolean().optional(),
  rankingProvider: z.enum(["Local Ollama", "Workers AI Free"]).optional(),
  boards: z.array(boardSchema).max(120),
  interval: z.union([
    z.literal(0),
    z.literal(1 / 60),
    z.literal(5 / 60),
    z.literal(15 / 60),
    z.literal(6),
    z.literal(12),
    z.literal(24),
  ]),
  followDays: z.number().int().min(0).max(90),
  style: z.enum(styles),
});
export type Preferences = z.infer<typeof preferencesSchema>;
export const questionSchema = z.object({
  prompt: short.min(1),
  answer: z.string().trim().max(5000),
  limit: z.number().int().min(0).max(10000),
  unit: z.enum(["words", "characters"]),
  required: z.boolean(),
});
export type Question = z.infer<typeof questionSchema>;
const destination = z
  .url({ protocol: /^https$/ })
  .max(1800)
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return !url.username && !url.password && !url.port;
  });
export const listingSchema = z.object({
  company: short.min(1),
  title: short.min(1),
  location: short,
  salary: short,
  mode: z.enum(modeOptions),
  type: z.enum(contracts),
  description: z.string().trim().min(30).max(32000),
  deadline: z.union([z.iso.date(), z.literal("")]),
  url: z.union([z.literal(""), destination]),
  applyUrl: destination.optional(),
  formUrl: destination
    .refine((value) =>
      /^https:\/\/(?:forms\.gle\/|docs\.google\.com\/forms\/)/i.test(value),
    )
    .optional(),
});
export type Listing = z.infer<typeof listingSchema>;
export type Posting = Listing & {
  id: string;
  source:
    | "Sample"
    | "Manual"
    | "Telegram"
    | "Career-Ops Map"
    | "LinkedIn alert"
    | "Imported"
    | Board["provider"];
  incomplete?: boolean;
  missingSince?: string;
  viaTelegram?: boolean;
  verifiedAt?: string;
  published: string;
  added: string;
  board?: Board;
  remoteId?: string;
  checked?: string;
  closed?: boolean;
  questions: Question[];
};
export const documentsSchema = z.object({
  Resume: z.string().trim().min(25).max(12000),
  CV: z.string().trim().min(25).max(22000),
  "Cover letter": z.string().trim().min(20).max(6000),
  subject: short.min(1),
  body: z.string().trim().min(12).max(6000),
  questions: z.array(questionSchema).max(30),
  attach: z.enum(["Resume", "CV"]),
  includeLetter: z.boolean(),
  style: z.enum(styles),
});
export type Documents = z.infer<typeof documentsSchema>;
export const templateFields = [
  "name",
  "role",
  "company",
  "skills",
  "example",
  "interest",
  "contribution",
] as const;
const wording = z
  .string()
  .trim()
  .min(2)
  .max(2000)
  .refine((text) => {
    const plain = text.replace(/\{\{(\w+)\}\}/g, (token, key) =>
      templateFields.some((field) => field === key) ? "" : token,
    );
    return !/[{}<>\\\0]/.test(plain);
  }, "Only supported plain-text fields are allowed.");
export const templateSchema = z.strictObject({
  version: z.literal(1),
  name: short.min(2).max(70),
  style: z.enum(styles),
  headline: wording.refine(
    (text) =>
      !text.includes("\n") &&
      text.includes("{{role}}") &&
      !/\{\{(?:example|interest|contribution)\}\}/.test(text),
  ),
  cover: wording.refine(
    (text) =>
      text.includes("{{name}}") &&
      text.includes("{{example}}") &&
      (text.includes("{{interest}}") || text.includes("{{role}}")),
  ),
  priority: z.enum([
    "Best evidence",
    "Education",
    "Experience",
    "Projects",
    "Skills",
  ]),
});
export type Template = z.infer<typeof templateSchema>;
export const baseTemplate: Template = {
  version: 1,
  name: "Candidate brief",
  style: "Compact",
  priority: "Best evidence",
  headline: "{{role}} at {{company}}",
  cover:
    "Dear Hiring Manager,\n\n{{interest}}\n\n{{example}}\n\n{{contribution}}\n\nBest regards,\n{{name}}",
};
export type Audit = {
  unsupportedTerms?: string[];
  pages: number;
  text: string;
  checks: { label: string; pass: boolean }[];
  covered: string[];
  missing: string[];
};
export type Kit = {
  conditions?: string;
  posting?: {
    company: string;
    title: string;
    url: string;
    applyUrl?: string;
    formUrl?: string;
    published: string;
    source: string;
  };
  fitAtDraft?: {
    score: number;
    coverage: number;
    missing: string[];
    checked: string;
  };
  template?: string;
  suggestions?: {
    target: "Resume" | "Cover letter" | number;
    text: string;
    label: string;
  }[];
  id: string;
  created: string;
  letter?: {
    format: "letter-v1";
    source: string;
    digest: string;
    engine: "pdfLaTeX" | "Letter preview";
  };
  docs: Documents;
  engine: string;
  feedback: string[];
  evidence: string[];
  profileVersion: number;
  description: string;
  audit: Record<DocumentKind, Audit>;
};
export type Event = {
  at: string;
  text: string;
  stage: Stage;
  type: "stage" | "note" | "followup" | "draft" | "send" | "practice";
};
export type Job = Posting & {
  resolvedForm?: { original: string; target: string };
  contacts?: Contact[];
  offer?: import("./compensation.ts").Offer;
  automation?: {
    state: "queued" | "review" | "prepared";
    reason?: string;
    attempts?: number;
    retry?: string;
    notified?: string;
  };
  stage: Stage;
  saved: boolean;
  analysis?: import("./report.ts").Analysis;
  research?: {
    url: string;
    excerpts: string[];
    checked: string;
    contacts?: Contact[];
    pages?: { url: string; excerpts: string[] }[];
    unavailable?: number;
  };
  events: Event[];
  kits: Kit[];
  priorDescriptions: { at: string; text: string }[];
  submittedKit?: string;
  interviewAt?: string;
  submission?: {
    state: "unknown" | "sent" | "failed";
    at: string;
    kit: string;
    to: string;
    receipt?: string;
  };
};
export const contactSchema = z.object({
  name: short.min(1).max(90),
  email: z.union([z.literal(""), z.email().max(180)]),
  role: z.enum(["Recruiter", "Hiring manager", "Team peer"]),
  source: short.min(1),
});
export type Contact = z.infer<typeof contactSchema>;
export const taskSchema = z.object({
  title: short.min(1),
  category: z.enum([
    "Research",
    "Practice",
    "Training",
    "Project",
    "Follow-up",
    "Review",
  ]),
  detail: z.string().trim().max(1200),
  due: z.union([z.iso.date(), z.literal("")]),
  job: short.optional(),
});
export type TaskInput = z.infer<typeof taskSchema>;
export type Task = TaskInput & {
  id: string;
  created: string;
  state: "Open" | "Paused" | "Done" | "Dismissed";
  completed?: string;
};
export type Workspace = {
  draftUsage?: { date: string; count: number };
  tasks?: Task[];
  rates?: import("./compensation.ts").Rate[];
  templates?: Template[];
  activeTemplate?: string;
  profile: Profile;
  profileVersion: number;
  preferences: Preferences;
  jobs: Job[];
  sample: boolean;
  lastScan?: string;
  nextBoard?: number;
  exportFiles?: Record<string, string>;
  mapPage?: {
    key: string;
    since: string;
    cursor?: string;
    checked: string;
    next: string;
    built?: string;
  };
  telegramSeen?: number[];
  mailSeen?: string[];
  feeds?: Record<
    string,
    {
      checked: string;
      failures: number;
      retry?: string;
      count?: number;
      added?: number;
      duplicates?: number;
      skipped?: number;
      deferred?: number;
      issue?: string;
      offset?: number;
      exclusions?: Record<string, number>;
    }
  >;
  reports: string[];
  chat: { prompt: string; response: string; at: string; cloud?: boolean }[];
  campaigns: { name: string; settings: Preferences }[];
};
export type Snapshot = {
  companion?: boolean;
  workspace: Workspace;
  revision: number;
  reviewKeys: Record<string, string>;
  local: boolean;
  ai: boolean;
  aiProvider: string;
  used: number;
  limit: number;
  gmail: boolean;
  linkedIn?: { name: string };
  telegram?: { connected: boolean; channels: string[]; alerts: boolean };
  addresses: string[];
  account: string;
  boards: Board[];
  notion?: string;
  researchSources: Record<string, string>;
};
export const iso = (time = Date.now()) => new Date(time).toISOString();
export const day = 86400000;
export function draftBudget(workspace: Workspace, now = Date.now()) {
  const date = iso(now).slice(0, 10);
  const used =
    workspace.draftUsage?.date === date ? workspace.draftUsage.count : 0;
  const limit = workspace.preferences.dailyDraftLimit ?? 0;
  return {
    date,
    used,
    limit,
    resume:
      limit && used >= limit
        ? iso((Math.floor(now / day) + 1) * day)
        : undefined,
  };
}
export const split = (line: string) =>
  line
    .split(/[,;\n]/)
    .map((value) => value.trim())
    .filter(Boolean);

export function emptyWorkspace(): Workspace {
  return {
    profile: {
      name: "",
      email: "",
      phone: "",
      location: "",
      links: "",
      cv: "",
      language: "English",
      voice: "Direct and concise",
      authorization: "",
      availability: "",
      goals: "",
      source: "",
      confirmed: false,
    },
    profileVersion: 0,
    sample: false,
    jobs: [],
    reports: [],
    chat: [],
    campaigns: [],
    preferences: {
      roles:
        "Cybersecurity, Security, Cloud, Automation, Software Engineer, Developer, DevOps",
      places: "India",
      earlyTech: true,
      autoDraft: true,
      freeAI: false,
      remoteIndia: true,
      modes: [],
      types: ["Internship", "Graduate"],
      minimumFit: 0,
      keywords: "",
      excluded: "",
      dealbreakers: "",
      salary: 0,
      boards: [],
      interval: 0,
      followDays: 10,
      style: "Classic",
    },
  };
}

export function newJob(posting: Posting): Job {
  return {
    ...posting,
    stage: "New",
    saved: false,
    events: [],
    kits: [],
    priorDescriptions: [],
  };
}

export function addEvent(
  job: Job,
  type: Event["type"],
  text: string,
  at = iso(),
) {
  job.events.unshift({ at, type, text, stage: job.stage });
}

export function followUp(job: Job, days: number) {
  if (!days || job.stage !== "Applied") return null;
  const touches = job.events.filter(
    (event) => event.type === "followup" || event.type === "stage",
  );
  const last = touches[0];
  if (!last || touches.filter((event) => event.type === "followup").length >= 2)
    return null;
  return new Date(last.at).getTime() + days * day;
}

export class Problem extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
