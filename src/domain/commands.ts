import { z } from "zod";
import {
  documentsSchema,
  formats,
  listingSchema,
  preferencesSchema,
  profileSchema,
  stages,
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
  z.object({
    action: z.literal("capture"),
    listing: listingSchema,
    prompts: z.array(z.string().trim().min(1).max(250)).max(30).optional(),
  }),
  z.object({ action: z.literal("link"), url }),
  z.object({
    action: z.literal("revise"),
    id,
    description: z.string().trim().min(30).max(32000),
  }),
  z.object({ action: z.literal("refresh"), id }),
  z.object({ action: z.literal("analyze"), id, confirm: z.literal(true) }),
  z.object({ action: z.literal("research"), id }),
  z.object({ action: z.literal("bookmark"), id }),
  z.object({ action: z.literal("hide"), id }),
  z.object({ action: z.literal("deleteJob"), id, confirm: z.literal(true) }),
  z.object({ action: z.literal("draft"), id, ai: z.boolean() }),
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
    format: z.enum(["pdf", "docx", "tex", "md", "txt"]),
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
  snapshot?: Snapshot;
  selected?: string;
  notice?: string;
  preview?: Preview;
  url?: string;
};
