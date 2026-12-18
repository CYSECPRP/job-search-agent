import { randomUUID } from "node:crypto";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import {
  changeStage,
  hasApplied,
  pending,
  preflight,
  questionFields,
  recordFollowUp,
} from "../domain/application.ts";
import { localAnswer } from "../domain/coach.ts";
import { evidenceLines, warnings } from "../domain/evaluation.ts";
import { analysisSchema, verifyAnalysis } from "../domain/report.ts";
import { type Command, type Result } from "../domain/commands.ts";
import { sampleWorkspace } from "../domain/sample.ts";
import {
  addEvent,
  emptyWorkspace,
  iso,
  newJob,
  outcomes,
  Problem,
  stages,
  type Job,
  type Posting,
  type Snapshot,
  type Workspace,
} from "../domain/workspace.ts";
import {
  boardKey,
  duplicate,
  fetchPosting,
  registry,
  resolveLink,
  revise,
  sameRole,
  scan,
} from "./discovery.ts";
import { latex, pdf, word } from "./documents.ts";
import { buildKit } from "./kit.ts";
import { research, researchDirectory, researchUrl } from "./research.ts";
import { aiSettings, askAssistant, minimize, modelBudget } from "./model.ts";
import { emailRoute, gmail, gmailEnabled } from "./submission.ts";
import { load, reserve, save, used } from "./store.ts";

export type Identity = { owner: string; email: string; local: boolean };

export function blank(identity: Identity) {
  const data = emptyWorkspace();
  data.profile.email = identity.email;
  data.preferences.boards = registry().slice(0, 3);
  return data;
}

export async function snapshot(
  identity: Identity,
  workspace: Workspace,
  revision: number,
): Promise<Snapshot> {
  const settings = aiSettings();
  const directory = researchDirectory();
  const researchSources: Record<string, string> = {};
  for (const job of workspace.jobs) {
    const url = researchUrl(job, directory);
    if (url) researchSources[job.id] = url;
  }
  return {
    workspace,
    revision,
    local: identity.local,
    account: identity.email,
    boards: registry(workspace.preferences.boards),
    researchSources,
    ai: settings.enabled,
    used: settings.enabled ? await used(identity.owner, "AI") : 0,
    limit: settings.limit,
    gmail: !identity.local && gmailEnabled(),
    addresses: identity.local
      ? []
      : workspace.jobs.filter((job) => emailRoute(job)).map((job) => job.id),
  };
}

export async function start(identity: Identity) {
  const { payload, revision } = await load(identity.owner, () => {
    const workspace = blank(identity);
    return identity.local
      ? { ...sampleWorkspace(), preferences: workspace.preferences }
      : workspace;
  });
  return snapshot(identity, payload, revision);
}

function find(workspace: Workspace, id: string) {
  const result = workspace.jobs.find((job) => job.id === id);
  if (!result) throw new Problem("Job not found.", 404);
  return result;
}

function insert(workspace: Workspace, posting: Posting, result: Result) {
  if (workspace.jobs.length >= 250)
    throw new Problem("Export and clear older records before adding jobs.");
  const match = workspace.jobs.find((job) => duplicate(job, posting));
  if (match) {
    result.notice = "Already tracked. Opening the original record.";
    result.selected = match.id;
    return;
  }
  if (
    workspace.jobs.some(
      (job) => job.source !== "Sample" && sameRole(job, posting),
    )
  )
    result.notice = "A similar role is already tracked. Check for a repost.";
  result.selected = posting.id;
  workspace.jobs.unshift(newJob(posting));
}

function history(workspace: Workspace, content: string) {
  let rows: Record<string, string>[];
  try {
    rows = parse(content, {
      columns: true,
      trim: true,
      skip_empty_lines: true,
      bom: true,
      max_record_size: 10000,
    });
  } catch {
    throw new Problem("Invalid tracker CSV.");
  }
  let added = 0;
  for (const row of rows) {
    if (
      !row.company ||
      !row.role ||
      !z.iso.date().safeParse(row.date).success ||
      row.date > iso().slice(0, 10)
    )
      continue;
    const stage = stages.find(
      (value) =>
        value.toLowerCase() === row.status?.replaceAll("_", " ").toLowerCase(),
    );
    if (
      !stage ||
      ["New", "Saved", "Drafted", "Ready", "Hidden"].includes(stage)
    )
      continue;
    const job = newJob({
      company: row.company.slice(0, 200),
      title: row.role.slice(0, 200),
      location: "",
      type: "Unspecified",
      mode: "Unspecified",
      id: randomUUID(),
      source: "Manual",
      added: iso(),
      published: "",
      description: "Imported application. Full job description not provided.",
      questions: [],
      salary: "",
      deadline: "",
      url: "",
    });
    if (
      workspace.jobs.some(
        (other) =>
          sameRole(other, job) &&
          other.events.some(
            (event) =>
              event.stage === "Applied" && event.at.startsWith(row.date),
          ),
      )
    )
      continue;
    changeStage(job, "Applied", row.date, "Imported from CSV", true);
    if (stage !== "Applied")
      changeStage(
        job,
        stage,
        row.date,
        row.notes?.slice(0, 1500) || "Imported outcome",
        true,
      );
    workspace.jobs.push(job);
    added++;
    if (workspace.jobs.length >= 250) break;
  }
  return `${added} applications imported. ${rows.length - added} duplicates, unsupported or invalid rows skipped.`;
}

async function attachment(
  job: Job,
  command: Extract<Command, { action: "file" }>,
) {
  const version = job.kits.find((kit) => kit.id === command.version);
  if (!version) throw new Problem("Document version not found.", 404);
  const { format, kind } = command;
  const text = version.docs[kind];
  const bytes =
    format === "pdf"
      ? await pdf(text, version.docs.style, version.created)
      : format === "docx"
        ? await word(text)
        : Buffer.from(format === "tex" ? latex(text) : text);
  const type =
    format === "pdf"
      ? "application/pdf"
      : format === "docx"
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : "text/plain; charset=utf-8";
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${kind.replaceAll(" ", "-")}.${format}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

async function jobAction(
  identity: Identity,
  workspace: Workspace,
  revision: number,
  command: Extract<Command, { id: string }>,
) {
  const job = find(workspace, command.id);
  const { owner } = identity;
  switch (command.action) {
    case "file":
      return attachment(job, command);
    case "research": {
      await reserve(owner, "Research", 1, 12, 200, 3600);
      job.research = await research(job);
      break;
    }
    case "analyze": {
      const { profile } = workspace;
      if (!profile.confirmed || warnings(job.description).length)
        throw new Problem(
          "Review your profile and resolve posting warnings first.",
        );
      const evidence = minimize(evidenceLines(profile.cv).join("\n")).slice(
        0,
        12000,
      );
      const posting = minimize(job.description).slice(0, 14000);
      const request = await modelBudget(owner, 1);
      const report = await request(
        analysisSchema,
        "Provide a short job fit assessment. For each of the five most important requirements include an exact quote from the job description and a verbatim excerpt of confirmed evidence. Use an empty evidence string if missing and explicitly describe the gap. Highlight work arrangements and career alignment. Suggest an honest positioning strategy, interview questions and employer risks. Do not infer work rights. No outside sources are available.",
        {
          posting,
          evidence,
          employer: job.company,
          title: job.title,
          goals: minimize(profile.goals),
          language: profile.language,
        },
      );
      job.analysis = {
        ...verifyAnalysis(report, posting, evidence),
        created: iso(),
        profileVersion: workspace.profileVersion,
        description: job.description,
      };
      break;
    }
    case "bookmark":
      job.saved = !job.saved;
      break;
    case "hide": {
      if (job.stage === "Hidden")
        job.stage = job.kits.length ? "Drafted" : "New";
      else changeStage(job, "Hidden", iso().slice(0, 10), "Hidden", true);
      break;
    }
    case "deleteJob": {
      if (pending(job))
        throw new Problem("Resolve the email before deleting this record.");
      workspace.jobs = workspace.jobs.filter((item) => item !== job);
      break;
    }
    case "refresh": {
      if (!job.board || !job.remoteId)
        throw new Problem(
          "Paste the current full description for manual postings.",
        );
      await reserve(owner, "Source check", 1, 50, 2000);
      try {
        const latest = await fetchPosting(job.board, job.remoteId);
        if (latest.title !== job.title || latest.url !== job.url)
          throw new Problem(
            "Posting identity changed. Check this job manually.",
          );
        revise(job, latest);
        job.deadline = latest.deadline;
        job.questions = latest.questions;
        job.closed = false;
      } catch (error) {
        if (!(error instanceof Problem && error.status === 410)) throw error;
        job.closed = true;
        addEvent(
          job,
          "note",
          "The employer board reports this posting is closed.",
        );
      }
      break;
    }
    case "revise": {
      if (job.board)
        throw new Problem("Refresh from the original board instead.");
      revise(job, { ...job, description: command.description });
      break;
    }
    case "draft":
    case "edit": {
      if (pending(job) || outcomes.includes(job.stage))
        throw new Problem("Resolve or close the existing application first.");
      if (command.action === "edit" && !job.kits.length)
        throw new Problem("Draft a kit first.");
      if (job.kits.length >= 20)
        throw new Problem(
          "Version limit reached. Export this job before creating another record.",
        );
      await reserve(owner, "PDF", 1, 60, 3000, 3600);
      const kit = await buildKit(
        workspace,
        job,
        command.action === "draft" && command.ai ? owner : undefined,
        command.action === "edit" ? command.docs : undefined,
      );
      job.kits.unshift(kit);
      if (!hasApplied(job)) job.stage = "Drafted";
      addEvent(job, "draft", `${kit.engine}: version ${job.kits.length}`);
      break;
    }
    case "ready": {
      const kit = job.kits[0];
      if (!kit || kit.id !== command.version || job.stage !== "Drafted")
        throw new Problem("Review the latest draft.");
      job.stage = "Ready";
      const reasons = preflight(workspace, job, kit).filter(
        (message) =>
          !message.startsWith("Sample workspace") &&
          !message.startsWith("Confirm location"),
      );
      if (reasons.length) throw new Problem(reasons.join(" "));
      addEvent(
        job,
        "note",
        `Reviewed version ${job.kits.length}. Not submitted.`,
      );
      break;
    }
    case "track":
      changeStage(
        job,
        command.stage,
        command.date,
        command.note,
        command.confirm,
      );
      break;
    case "note":
      addEvent(job, command.practice ? "practice" : "note", command.note);
      break;
    case "interview": {
      if (job.stage !== "Interview")
        throw new Problem("Confirm the interview stage first.");
      job.interviewAt = command.at;
      addEvent(job, "note", `Interview booked: ${command.at}`);
      break;
    }
    case "followup":
      recordFollowUp(job, workspace);
      break;
    case "preview":
    case "send": {
      if (identity.local) throw new Problem("Local preview cannot send mail.");
      const response = await gmail(
        owner,
        identity.email,
        revision,
        workspace,
        job,
        command.access,
        command.action === "send" ? command : undefined,
      );
      return typeof response === "number"
        ? { snapshot: await snapshot(identity, workspace, response) }
        : { preview: response };
    }
    case "reconcile": {
      if (job.submission?.state !== "unknown")
        throw new Problem("No ambiguous send to reconcile.");
      job.submission.state = "failed";
      addEvent(
        job,
        "note",
        "User checked Gmail and confirmed that the message was not sent.",
      );
      break;
    }
  }
}

export async function execute(
  identity: Identity,
  revision: number,
  command: Command,
): Promise<Result | Response> {
  const { owner } = identity;
  const { payload: workspace, revision: current } = await load(owner);
  if (current !== revision)
    throw new Problem("Workspace changed. Reload before continuing.", 409);
  const result: Result = {};
  let reschedule = false;
  switch (command.action) {
    case "profile": {
      if (
        !command.profile.name ||
        !command.profile.email ||
        command.profile.cv.length < 25
      )
        throw new Problem("Enter your name, email and resume text.");
      if (workspace.sample) {
        workspace.jobs = workspace.jobs.filter(
          (job) => job.source !== "Sample",
        );
        workspace.chat = [];
        workspace.sample = false;
      }
      workspace.profile = { ...command.profile, confirmed: true };
      workspace.profileVersion++;
      for (const job of workspace.jobs)
        if (job.stage === "Ready" && !pending(job)) job.stage = "Drafted";
      break;
    }
    case "preferences": {
      const allowed = registry(
        identity.local ? command.settings.boards : [],
      ).map(boardKey);
      const boards = command.settings.boards.map(boardKey);
      if (
        boards.some((key) => !allowed.includes(key)) ||
        new Set(boards).size !== boards.length ||
        (command.settings.interval && !boards.length)
      )
        throw new Problem(
          "Select valid employer boards for scheduled searches.",
        );
      workspace.preferences = command.settings;
      reschedule = true;
      if (command.campaign) {
        workspace.campaigns = [
          { name: command.campaign, settings: command.settings },
          ...workspace.campaigns.filter(
            (item) => item.name !== command.campaign,
          ),
        ].slice(0, 12);
      }
      break;
    }
    case "forgetCampaign":
      workspace.campaigns = workspace.campaigns.filter(
        (item) => item.name !== command.name,
      );
      break;
    case "scan":
      await reserve(owner, "Search", 1, 12, 300, 3600);
      await scan(workspace);
      reschedule = true;
      break;
    case "capture":
      insert(
        workspace,
        {
          ...command.listing,
          id: randomUUID(),
          added: iso(),
          source: "Manual",
          published: "",
          questions: questionFields(command.prompts || []),
        },
        result,
      );
      break;
    case "link": {
      const link = resolveLink(
        command.url,
        registry(workspace.preferences.boards),
      );
      if (!link)
        throw new Problem(
          "That link is not on an enabled board. Paste the full job description.",
        );
      await reserve(owner, "Source check", 1, 50, 2000);
      insert(workspace, await fetchPosting(link.board, link.id), result);
      break;
    }
    case "chat": {
      const job = command.job ? find(workspace, command.job) : undefined;
      const response = command.ai
        ? await askAssistant(owner, command.prompt, {
            evidence: workspace.profile.confirmed
              ? minimize(workspace.profile.cv).slice(0, 9000)
              : "",
            role: job?.title,
            description: minimize(job?.description || "").slice(0, 8000),
            previous: workspace.chat
              .slice(-3)
              .map((item) => [
                minimize(item.prompt).slice(0, 600),
                minimize(item.response).slice(0, 1200),
              ]),
          })
        : localAnswer(workspace, command.prompt, job);
      workspace.chat = [
        ...workspace.chat,
        { prompt: command.prompt, response, at: iso() },
      ].slice(-60);
      break;
    }
    case "clearChat":
      workspace.chat = [];
      break;
    case "importHistory":
      result.notice = history(workspace, command.csv);
      break;
    case "reset": {
      if (command.scope === "all") {
        const cleared = blank(identity);
        const next = await save(owner, revision, cleared, true);
        return { snapshot: await snapshot(identity, cleared, next) };
      }
      workspace.chat = [];
      if (command.scope === "jobs") {
        workspace.jobs = [];
        workspace.reports = [];
        delete workspace.lastScan;
      } else {
        workspace.profile = blank(identity).profile;
        workspace.profileVersion++;
        for (const job of workspace.jobs) delete job.analysis;
      }
      break;
    }
    default: {
      const direct = await jobAction(identity, workspace, revision, command);
      if (direct) return direct;
    }
  }
  const saved = await save(owner, revision, workspace, reschedule);
  result.snapshot = await snapshot(identity, workspace, saved);
  return result;
}
