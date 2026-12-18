import { z } from "zod";
import { offerSchema, rateSchema } from "./compensation.ts";
import { googleForm, type FormPacket } from "./forms.ts";
import {
  documentsSchema,
  contactSchema,
  formats,
  listingSchema,
  preferencesSchema,
  profileSchema,
  sources,
  stages,
  templateSchema,
  taskSchema,
  type Employer,
  type PublicProject,
  type Snapshot,
} from "./workspace.ts";

const id = z.string().min(1).max(90);
const note = z.string().trim().max(5000);
const url = z.url({ protocol: /^https$/ }).max(1800);
const access = z.string().min(1).max(5000);
export const actions = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("profile"),
    profile: profileSchema,
    confirm: z.literal(true),
  }),
  z.object({
    action: z.literal("preferences"),
    settings: preferencesSchema,
    campaign: z.string().trim().max(65),
  }),
  z.object({ action: z.literal("forgetCampaign"), name: id }),
  z.object({ action: z.literal("scan") }),
  z.object({ action: z.literal("referenceCheck") }),
  z.object({
    action: z.literal("feedTest"),
    recipe: z.string().max(8192),
    sample: z.string().min(1).max(200000),
  }),
  z.object({
    action: z.literal("planTasks"),
    items: z.array(taskSchema).min(1).max(12),
  }),
  z.object({
    action: z.literal("taskState"),
    task: id,
    state: z.enum(["Open", "Paused", "Done", "Dismissed", "Remove"]),
  }),
  z.object({
    action: z.literal("benchmark"),
    rates: z.array(rateSchema).max(1000),
    confirm: z.literal(true),
  }),
  z.object({ action: z.literal("offer"), id, offer: offerSchema.nullable() }),
  z.object({ action: z.literal("testTemplate"), template: templateSchema }),
  z.object({
    action: z.literal("saveTemplate"),
    template: templateSchema,
    confirm: z.literal(true),
  }),
  z.object({
    action: z.literal("selectTemplate"),
    name: z.string().max(70),
    remove: z.boolean(),
  }),
  z.object({
    action: z.literal("projectEvidence"),
    user: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/),
    confirm: z.literal(true),
  }),
  z.object({
    action: z.literal("triage"),
    ids: z.array(id).min(1).max(100),
    operation: z.enum(["Save", "Hide", "Restore", "Prepare"]),
  }),
  z.object({ action: z.literal("moreMap") }),
  z.object({
    action: z.literal("findEmployer"),
    provider: z.enum(sources),
    query: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9][\w .-]{1,70}$/),
  }),
  z.object({ action: z.literal("detectSource"), url }),
  z.object({
    action: z.literal("leads"),
    confirm: z.literal(true),
    leads: z
      .array(
        listingSchema.extend({
          source: z.enum(["LinkedIn alert", "Imported"]),
          description: z.union([
            z.literal(""),
            listingSchema.shape.description,
          ]),
          url,
        }),
      )
      .min(1)
      .max(100),
  }),
  z.object({
    action: z.literal("mailReview"),
    confirm: z.literal(true),
    changes: z
      .array(
        z.object({
          key: z.string().regex(/^[a-f0-9]{64}$/),
          id,
          stage: z.enum([
            "Applied",
            "Assessment",
            "Interview",
            "Offer",
            "Rejected",
          ]),
          date: z.iso.date(),
          subject: z.string().trim().min(1).max(240),
        }),
      )
      .min(1)
      .max(50),
  }),
  z.object({ action: z.literal("prepareNext") }),
  z.object({ action: z.literal("telegramPair"), confirm: z.literal(true) }),
  z.object({ action: z.literal("telegramDisconnect") }),
  z.object({
    action: z.literal("telegramSettings"),
    channels: z.array(z.string().regex(/^-\d{5,18}$/)).max(5),
    alerts: z.boolean(),
    confirm: z.literal(true),
  }),
  z.object({
    action: z.literal("verifyPosting"),
    id,
    formUrl: url.refine(googleForm).optional(),
    confirm: z.literal(true),
  }),
  z.object({
    action: z.literal("stageForm"),
    id,
    version: id,
    attach: z.boolean(),
    confirm: z.literal(true),
  }),
  z.object({
    action: z.literal("capture"),
    listing: listingSchema,
    prompts: z.array(z.string().trim().min(1).max(250)).max(30).optional(),
  }),
  z.object({ action: z.literal("link"), url }),
  z.object({
    action: z.literal("revise"),
    id,
    lead: listingSchema
      .pick({ company: true, title: true, location: true, type: true })
      .optional(),
    description: z.string().trim().min(30).max(32000),
  }),
  z.object({ action: z.literal("refresh"), id }),
  z.object({ action: z.literal("analyze"), id, confirm: z.literal(true) }),
  z.object({ action: z.literal("research"), id }),
  z.object({
    action: z.literal("contacts"),
    id,
    contacts: z.array(contactSchema).max(25),
    confirm: z.literal(true),
  }),
  z.object({ action: z.literal("bookmark"), id }),
  z.object({ action: z.literal("hide"), id }),
  z.object({ action: z.literal("deleteJob"), id, confirm: z.literal(true) }),
  z.object({
    action: z.literal("draft"),
    id,
    ai: z.boolean(),
    angle: z
      .object({
        why: note.max(500),
        problem: note.max(500),
        approach: note.max(500),
        tone: z.enum(["Standard", "Formal", "Conversational"]),
      })
      .optional(),
  }),
  z.object({ action: z.literal("edit"), id, docs: documentsSchema }),
  z.object({
    action: z.literal("ready"),
    id,
    version: id,
    confirm: z.literal(true),
  }),
  z.object({
    action: z.literal("track"),
    id,
    stage: z.enum(stages),
    date: z.iso.date(),
    note,
    confirm: z.boolean(),
  }),
  z.object({
    action: z.literal("note"),
    id,
    note: note.min(1),
    practice: z.boolean().optional(),
  }),
  z.object({ action: z.literal("interview"), id, at: z.iso.datetime() }),
  z.object({ action: z.literal("followup"), id }),
  z.object({
    action: z.literal("chat"),
    job: id.optional(),
    prompt: note.min(1),
    ai: z.boolean(),
  }),
  z.object({ action: z.literal("clearChat") }),
  z.object({ action: z.literal("preview"), id, access }),
  z.object({
    action: z.literal("send"),
    id,
    access,
    seal: z.string().length(64),
    expires: z.number().int(),
    confirm: z.literal(true),
  }),
  z.object({ action: z.literal("reconcile"), id, confirm: z.literal(true) }),
  z.object({
    action: z.literal("file"),
    id,
    version: id,
    kind: z.enum(formats),
    format: z.enum(["pdf", "docx", "tex", "md", "txt", "zip"]),
  }),
  z.object({
    action: z.literal("importHistory"),
    csv: z.string().trim().min(1).max(150000),
  }),
  z.object({
    action: z.literal("reset"),
    scope: z.enum(["profile", "jobs", "all"]),
    confirm: z.literal("RESET"),
  }),
]);

export type Command = z.infer<typeof actions>;
export type IntegrationCommand =
  | { action: "notionConnect" | "notionDisconnect" }
  | { action: "notionSync"; source: string; ids: string[]; confirm: true }
  | { action: "notionPublish"; confirm: true };
export type Preview = {
  from: string;
  to: string;
  subject: string;
  body: string;
  files: string[];
  expires: number;
  seal: string;
};
export type Result = {
  releases?: import("./catalog.ts").VersionReport[];
  previewRows?: {
    company: string;
    title: string;
    url: string;
    description: string;
    location: string;
  }[];
  trial?: { resume: string; letter: string; pages: number[] };
  projects?: PublicProject[];
  employers?: Employer[];
  recipe?: string;
  form?: FormPacket;
  snapshot?: Snapshot;
  selected?: string;
  notice?: string;
  preview?: Preview;
  url?: string;
};
