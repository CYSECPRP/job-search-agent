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
export const sources = ["Greenhouse", "Lever", "Ashby"] as const;
export const boardSchema = z.object({
  provider: z.enum(sources),
  slug: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{1,64}$/),
});
export type Board = z.infer<typeof boardSchema>;
const short = z
  .string()
  .trim()
  .max(250)
  .regex(/^[^\r\n\0]*$/);
export const profileSchema = z.object({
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
});
export type Profile = z.infer<typeof profileSchema>;
export const preferencesSchema = z.object({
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
  boards: z.array(boardSchema).max(12),
  interval: z.union([z.literal(0), z.literal(6), z.literal(12), z.literal(24)]),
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
export const listingSchema = z.object({
  company: short.min(1),
  title: short.min(1),
  location: short,
  salary: short,
  mode: z.enum(modeOptions),
  type: z.enum(contracts),
  description: z.string().trim().min(30).max(32000),
  deadline: z.union([z.iso.date(), z.literal("")]),
  url: z.union([
    z.literal(""),
    z
      .url({ protocol: /^https$/ })
      .max(1800)
      .refine((value) => !new URL(value).username && !new URL(value).password),
  ]),
});
export type Listing = z.infer<typeof listingSchema>;
export type Posting = Listing & {
  id: string;
  source: "Sample" | "Manual" | Board["provider"];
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
export type Audit = {
  pages: number;
  text: string;
  checks: { label: string; pass: boolean }[];
  covered: string[];
  missing: string[];
};
export type Kit = {
  id: string;
  created: string;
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
  stage: Stage;
  saved: boolean;
  analysis?: import("./report.ts").Analysis;
  research?: { url: string; excerpts: string[]; checked: string };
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
export type Workspace = {
  profile: Profile;
  profileVersion: number;
  preferences: Preferences;
  jobs: Job[];
  sample: boolean;
  lastScan?: string;
  reports: string[];
  chat: { prompt: string; response: string; at: string }[];
  campaigns: { name: string; settings: Preferences }[];
};
export type Snapshot = {
  workspace: Workspace;
  revision: number;
  local: boolean;
  ai: boolean;
  used: number;
  limit: number;
  gmail: boolean;
  addresses: string[];
  account: string;
  boards: Board[];
  notion?: string;
  researchSources: Record<string, string>;
};
export const iso = (time = Date.now()) => new Date(time).toISOString();
export const day = 86400000;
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
