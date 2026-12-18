import { randomUUID } from "node:crypto";
import { zipSync } from "fflate";
import { digest } from "./render.ts";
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
import { markdownRows } from "../domain/exchange.ts";
import { confirmDestination } from "../domain/forms.ts";
import {
  candidateFacts,
  evidenceLines,
  warnings,
} from "../domain/evaluation.ts";
import { analysisSchema, verifyAnalysis } from "../domain/report.ts";
import { type Command, type Result } from "../domain/commands.ts";
import { sampleWorkspace } from "../domain/sample.ts";
import {
  addEvent,
  emptyWorkspace,
  formats,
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
  importLeads,
  parsePosting,
  fetchPosting,
  queueDraft,
  refreshTracked,
  registry,
  resolveLink,
  revise,
  sameRole,
  scan,
  scanMap,
} from "./discovery.ts";
import { latex, word } from "./documents.ts";
import { buildKit, kitPdf } from "./kit.ts";
import { detectBoard, findEmployer } from "./boards.ts";
import { parseFeed, portalSchema } from "./portals.ts";
import { referenceReport } from "./catalog.ts";
import { prepareNext } from "./automation.ts";
import { companionEnabled } from "./companion.ts";
import { formPacket } from "./handoff.ts";
import { readOverleaf } from "./overleaf.ts";
import {
  publicProjects,
  research,
  researchDirectory,
  researchUrl,
} from "./research.ts";
import { aiSettings, askAssistant, minimize, modelBudget } from "./model.ts";
import { emailRoute, gmail, gmailEnabled, reviewKey } from "./submission.ts";
import { load, reserve, save, used } from "./store.ts";
import {
  configureTelegram,
  disconnectTelegram,
  pairTelegram,
  telegramEnabled,
  telegramStatus,
} from "./telegram.ts";

export type Identity = {
  owner: string;
  email: string;
  local: boolean;
  linkedIn?: { name: string };
};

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
    reviewKeys: Object.fromEntries(
      workspace.jobs.map((job) => [job.id, reviewKey(workspace, job)]),
    ),
    local: identity.local,
    companion: !identity.local && companionEnabled(identity.owner),
    account: identity.email,
    linkedIn: identity.linkedIn,
    boards: registry(workspace.preferences.boards),
    researchSources,
    ai: settings.enabled,
    aiProvider: settings.provider,
    used: settings.enabled ? await used(identity.owner, "AI") : 0,
    limit: settings.limit,
    gmail: !identity.local && gmailEnabled(),
    telegram:
      !identity.local && telegramEnabled()
        ? await telegramStatus(identity.owner)
        : undefined,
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
  const match = workspace.jobs.find((job) => duplicate(job, posting));
  if (match) {
    if (match.incomplete && posting.board && !posting.incomplete)
      refreshTracked(workspace, match, posting);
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
  const job = newJob(posting);
  queueDraft(workspace, job);
  workspace.jobs.unshift(job);
}

function history(workspace: Workspace, content: string) {
  let rows: Record<string, string>[];
  try {
    rows = /^\s*\|/m.test(content)
      ? markdownRows(content)
      : parse(content, {
          columns: (headers: string[]) =>
            headers.map((header) => header.trim().toLowerCase()),
          trim: true,
          skip_empty_lines: true,
          bom: true,
          max_record_size: 10000,
        });
  } catch {
    throw new Problem("Invalid tracker table.");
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
    const status = row.status?.replaceAll("_", " ").trim().toLowerCase();
    const stage =
      status === "hired"
        ? "Accepted"
        : status === "offer declined"
          ? "Declined"
          : stages.find((value) => value.toLowerCase() === status);
    if (
      !stage ||
      ["New", "Saved", "Drafted", "Ready", "Hidden"].includes(stage)
    )
      continue;
    const job = newJob({
      company: row.company.slice(0, 200),
      title: row.role.slice(0, 200),
      location: (row.location ?? "").slice(0, 250),
      type: "Unspecified",
      mode: "Unspecified",
      id: randomUUID(),
      source: "Imported",
      added: iso(),
      published: "",
      description: "Imported application. Full job description not provided.",
      questions: [],
      salary: (row.salary ?? "").slice(0, 250),
      deadline: z.iso.date().safeParse(row.deadline).data ?? "",
      url:
        z
          .url({ protocol: /^https$/ })
          .max(1800)
          .refine(
            (value) =>
              !new URL(value).username &&
              !new URL(value).password &&
              !new URL(value).port,
          )
          .safeParse(row.url || row.source).data ?? "",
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
    changeStage(job, "Applied", row.date, "Imported from tracker", true);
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
  }
  return `${added} applications imported. ${rows.length - added} duplicates, unsupported or invalid rows skipped.`;
}

async function attachment(
  owner: string,
  job: Job,
  command: Extract<Command, { action: "file" }>,
) {
  const version = job.kits.find((kit) => kit.id === command.version);
  if (!version) throw new Problem("Document version not found.", 404);
  const { format, kind } = command;
  if (format === "zip") {
    const files: Record<string, Uint8Array> = {
      "job-description.txt": Buffer.from(version.description),
      "answers.json": Buffer.from(
        JSON.stringify(version.docs.questions, null, 2),
      ),
      "email.txt": Buffer.from(
        `${version.docs.subject}\n\n${version.docs.body}`,
      ),
      "review.json": Buffer.from(
        JSON.stringify(
          {
            fit: version.fitAtDraft,
            audit: version.audit,
            evidence: version.evidence,
          },
          null,
          2,
        ),
      ),
    };
    for (const document of formats) {
      const name = document.replaceAll(" ", "-");
      const resume = document === "Resume" && version.letter;
      const proof = resume && resume.engine === "Letter preview";
      files[`${name}${proof ? "-proof" : ""}.pdf`] = await kitPdf(
        owner,
        version,
        document,
      );
      files[`${name}.tex`] = Buffer.from(
        resume ? resume.source : latex(version.docs[document]),
      );
      files[`${name}.txt`] = Buffer.from(version.docs[document]);
    }
    const manifest = {
      version: version.id,
      created: version.created,
      posting: version.posting,
      recordedAsSubmitted: job.submittedKit === version.id,
      resumeRenderer: version.letter?.engine ?? "PDFKit",
      sha256: Object.fromEntries(
        Object.entries(files).map(([name, bytes]) => [name, digest(bytes)]),
      ),
    };
    files["manifest.json"] = Buffer.from(JSON.stringify(manifest, null, 2));
    return new Response(Uint8Array.from(zipSync(files, { level: 3 })), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": "attachment; filename=application.zip",
        "Cache-Control": "private, no-store",
      },
    });
  }
  const text = version.docs[kind];
  const bytes =
    format === "pdf"
      ? await kitPdf(owner, version, kind)
      : format === "docx"
        ? await word(text)
        : Buffer.from(
            format === "tex"
              ? kind === "Resume" && version.letter
                ? version.letter.source
                : latex(text)
              : text,
          );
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
      return attachment(owner, job, command);
    case "research": {
      await reserve(owner, "Research", 1, 12, 200, 3600);
      job.research = await research(job);
      break;
    }
    case "contacts":
      job.contacts = command.contacts;
      break;
    case "stageForm":
      return {
        form: await formPacket(
          owner,
          workspace,
          job,
          command.version,
          command.attach,
        ),
      };
    case "verifyPosting":
      if (hasApplied(job) || pending(job))
        throw new Problem(
          "This application has a submission or unresolved delivery.",
        );
      confirmDestination(job, command.formUrl);
      job.verifiedAt = iso();
      addEvent(
        job,
        "note",
        "Candidate checked the employer, posting and destination. Not submitted.",
      );
      break;
    case "analyze": {
      if (job.source === "Telegram" || job.viaTelegram)
        throw new Problem("Forwarded messages use local analysis only.");
      const { profile } = workspace;
      if (!profile.confirmed || warnings(job.description).length)
        throw new Problem(
          "Review your profile and resolve posting warnings first.",
        );
      const evidence = minimize(
        evidenceLines(candidateFacts(profile)).join("\n"),
        profile.name,
      ).slice(0, 12000);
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
    case "offer":
      if (command.offer) job.offer = command.offer;
      else delete job.offer;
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
      workspace.tasks = workspace.tasks?.filter((item) => item.job !== job.id);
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
        if (
          !job.incomplete &&
          (latest.title !== job.title || latest.url !== job.url)
        )
          throw new Problem(
            "Posting identity changed. Check this job manually.",
          );
        if (hasApplied(job)) revise(job, latest);
        else {
          refreshTracked(workspace, job, latest);
          job.questions = latest.questions;
        }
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
      if (job.board && !job.incomplete)
        throw new Problem("Refresh from the original board instead.");
      if (command.lead) {
        if (
          (job.source !== "Telegram" && !job.incomplete) ||
          job.kits.length ||
          pending(job) ||
          hasApplied(job)
        )
          throw new Problem("Only unprepared leads can be corrected here.");
        Object.assign(job, command.lead);
        delete job.verifiedAt;
        addEvent(job, "note", "Candidate corrected forwarded job details.");
      }
      revise(job, { ...job, description: command.description });
      if (job.incomplete) {
        if (
          !command.lead ||
          job.company.endsWith("unconfirmed") ||
          job.title.endsWith("unconfirmed") ||
          /^LinkedIn job \d+$/i.test(job.title)
        )
          throw new Problem(
            "Confirm the correct employer and role for this lead.",
          );
        delete job.incomplete;
        if (job.board) {
          addEvent(
            job,
            "note",
            `Candidate supplied the JD for ${job.board.provider}: ${job.board.slug}. Manual verification required.`,
          );
          delete job.board;
          delete job.remoteId;
          job.source = "Imported";
        }
        delete job.checked;
        delete job.missingSince;
        delete job.verifiedAt;
      }
      queueDraft(workspace, job);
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
        false,
        command.action === "draft" ? command.angle : undefined,
      );
      job.kits.unshift(kit);
      job.automation = { state: "prepared" };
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
  expected?: string,
): Promise<Result | Response> {
  const { owner } = identity;
  const { payload: workspace, revision: current } = await load(owner);
  if (
    current !== revision &&
    command.action !== "send" &&
    command.action !== "file" &&
    !(
      expected &&
      "id" in command &&
      [
        "draft",
        "edit",
        "ready",
        "preview",
        "verifyPosting",
        "stageForm",
      ].includes(command.action) &&
      expected === reviewKey(workspace, find(workspace, command.id))
    )
  )
    throw new Problem("Workspace changed. Reload before continuing.", 409);
  const result: Result = {};
  let reschedule = false;
  switch (command.action) {
    case "telegramPair":
    case "telegramSettings":
    case "telegramDisconnect": {
      if (identity.local || !telegramEnabled())
        throw new Problem("Telegram is not enabled.");
      if (command.action === "telegramPair")
        return { url: await pairTelegram(owner) };
      if (command.action === "telegramSettings")
        await configureTelegram(owner, command.channels, command.alerts);
      else await disconnectTelegram(owner);
      return { snapshot: await start(identity) };
    }
    case "projectEvidence":
      await reserve(owner, "Project lookup", 1, 10, 50, 3600);
      return { projects: await publicProjects(command.user) };
    case "profile": {
      if (
        /\\(?:documentclass|begin\{document\}|resumeSubheading\b)/.test(
          command.profile.cv,
        )
      ) {
        command.profile.cv = readOverleaf(command.profile.cv);
        command.profile.layout = "letter-v1";
      }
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
      for (const job of workspace.jobs) {
        if (job.stage === "Ready" && !pending(job)) job.stage = "Drafted";
        if (
          (job.automation || (job.stage === "New" && !job.kits.length)) &&
          job.kits[0]?.engine !== "Edited"
        )
          queueDraft(workspace, job);
      }
      break;
    }
    case "preferences": {
      if (
        command.settings.readExports &&
        (identity.local || !companionEnabled(owner))
      )
        throw new Problem("The personal export folder is not configured.");
      const allowed = registry(
        identity.local ? command.settings.boards : [],
      ).map(boardKey);
      const boards = command.settings.boards.map(boardKey);
      if (
        boards.some((key) => !allowed.includes(key)) ||
        new Set(boards).size !== boards.length ||
        (command.settings.interval &&
          !boards.length &&
          !command.settings.catalog &&
          !command.settings.readExports)
      )
        throw new Problem(
          "Select valid employer boards for scheduled searches.",
        );
      if (
        command.settings.catalog?.query !==
          workspace.preferences.catalog?.query ||
        command.settings.catalog?.country !==
          workspace.preferences.catalog?.country
      ) {
        delete workspace.mapPage;
        if (workspace.feeds) delete workspace.feeds.Map;
      }
      if (
        JSON.stringify(workspace.preferences.boards) !==
        JSON.stringify(command.settings.boards)
      )
        workspace.nextBoard = 0;
      workspace.preferences = command.settings;
      for (const job of workspace.jobs) {
        if (
          job.stage === "New" &&
          !job.kits.length &&
          job.source !== "Telegram"
        )
          queueDraft(workspace, job);
      }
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
    case "prepareNext":
      if (!identity.local)
        throw new Problem("Hosted drafts are processed by the worker.");
      await prepareNext(owner, workspace);
      break;
    case "findEmployer":
      await reserve(owner, "Directory", 1, 60, 1200, 3600);
      return { employers: await findEmployer(command.provider, command.query) };
    case "referenceCheck":
      await reserve(owner, "Reference versions", 1, 6, 12, 3600);
      return {
        releases: await Promise.all([
          referenceReport("career"),
          referenceReport("jobs"),
        ]),
      };
    case "feedTest": {
      await reserve(owner, "Feed sample", 1, 50, 500, 3600);
      try {
        const portal = portalSchema.parse(JSON.parse(command.recipe));
        const rows = parseFeed(portal, command.sample).slice(0, 50);
        const previewRows = rows.flatMap((row, index) => {
          const record = parsePosting(
            { provider: "Portal", slug: portal.slug },
            { ...row, id: String(index) },
          );
          if (!record) return [];
          const { company, title, url, description, location } = record;
          return [{ company, title, url, description, location }];
        });
        if (!previewRows.length)
          throw new Problem(
            "No supported rows. Verify the feed format and allowed hosts.",
          );
        return { recipe: JSON.stringify(portal, null, 2), previewRows };
      } catch (error) {
        if (error instanceof Problem) throw error;
        throw new Problem(
          "Use a valid data-only portal configuration and matching feed sample.",
        );
      }
    }
    case "detectSource": {
      const known = detectBoard(command.url);
      const target = new URL(command.url);
      if (known)
        return {
          employers: [
            { name: known.board.slug, board: known.board, url: target.href },
          ],
        };
      target.hash = "";
      target.search = "";
      const slug = target.hostname.replace(/[^a-z0-9]/gi, "-").slice(0, 64);
      const recipe = portalSchema.parse({
        slug,
        company: target.hostname,
        url: target.href,
      });
      return { recipe: JSON.stringify(recipe, null, 2) };
    }
    case "leads": {
      const postings = command.leads.map((lead) => {
        const url = new URL(lead.url);
        if (
          url.username ||
          url.password ||
          url.port ||
          (lead.source === "LinkedIn alert" &&
            !/^https:\/\/www\.linkedin\.com\/jobs\/view\/\d+$/.test(lead.url))
        )
          throw new Problem("Check the selected posting links.");
        return {
          ...lead,
          id: randomUUID(),
          added: iso(),
          published: "",
          questions: [],
          incomplete: !lead.description,
        };
      });
      const added = importLeads(workspace, postings);
      result.notice = `${added} new, ${postings.length - added} already tracked.`;
      break;
    }
    case "mailReview": {
      const seen = new Set(workspace.mailSeen);
      let count = 0;
      for (const change of command.changes) {
        if (seen.has(change.key)) continue;
        const job = find(workspace, change.id);
        if (
          pending(job) ||
          outcomes.includes(job.stage) ||
          job.stage === "Hidden" ||
          job.source === "Sample" ||
          job.stage === change.stage
        )
          throw new Problem(
            "A selected record is closed, ambiguous or already updated. Review it again.",
          );
        const submitted = job.events.find(
          (event) => event.stage === "Applied" && event.type === "stage",
        );
        if (submitted && change.date < submitted.at.slice(0, 10))
          throw new Problem("The reply predates the application.");
        changeStage(
          job,
          change.stage,
          change.date,
          `Reviewed email: ${change.subject}`,
          true,
        );
        seen.add(change.key);
        count++;
      }
      workspace.mailSeen = [...seen].slice(-2000);
      result.notice = `${count} confirmed status updates.`;
      break;
    }
    case "testTemplate":
    case "saveTemplate": {
      await reserve(owner, "Template", 1, 30, 1000, 3600);
      const example = sampleWorkspace();
      example.templates = [command.template];
      example.activeTemplate = command.template.name;
      const trial = await buildKit(example, example.jobs[0]);
      if (
        !trial.template ||
        Object.values(trial.audit).some((audit) =>
          audit.checks.some((check) => !check.pass),
        )
      )
        throw new Problem(
          "Template did not pass the sample PDF or claim checks. Keep candidate facts in placeholders.",
        );
      if (command.action === "testTemplate")
        return {
          trial: {
            resume: trial.docs.Resume,
            letter: trial.docs["Cover letter"],
            pages: Object.values(trial.audit).map((audit) => audit.pages),
          },
        };
      const others = (workspace.templates ?? []).filter(
        (item) => item.name !== command.template.name,
      );
      if (others.length >= 15)
        throw new Problem("Remove a preset before storing another.");
      workspace.templates = [command.template, ...others];
      workspace.activeTemplate = command.template.name;
      break;
    }
    case "selectTemplate": {
      if (
        command.name &&
        !workspace.templates?.some((item) => item.name === command.name)
      )
        throw new Problem("Template not found.");
      if (command.remove) {
        workspace.templates = workspace.templates?.filter(
          (item) => item.name !== command.name,
        );
        if (workspace.activeTemplate === command.name)
          delete workspace.activeTemplate;
      } else workspace.activeTemplate = command.name || undefined;
      break;
    }
    case "triage": {
      if (
        command.operation === "Prepare" &&
        (!workspace.preferences.autoDraft ||
          !workspace.profile.confirmed ||
          workspace.sample)
      )
        throw new Problem(
          "Confirm your profile and enable automatic preparation in Search preferences first.",
        );
      let changed = 0;
      for (const id of new Set(command.ids)) {
        const job = find(workspace, id);
        if (
          hasApplied(job) ||
          pending(job) ||
          job.kits.length ||
          !["New", "Saved", "Hidden"].includes(job.stage)
        )
          continue;
        if (command.operation === "Restore" && job.stage === "Hidden") {
          job.stage = "New";
          queueDraft(workspace, job);
        } else if (job.stage === "Hidden" || command.operation === "Restore")
          continue;
        else if (command.operation === "Save") job.saved = true;
        else if (command.operation === "Hide") {
          changeStage(
            job,
            "Hidden",
            iso().slice(0, 10),
            "Skipped in triage",
            true,
          );
          delete job.automation;
        } else queueDraft(workspace, job);
        changed++;
      }
      result.notice = `${changed} records processed. Nothing submitted.`;
      break;
    }
    case "planTasks": {
      const tasks = (workspace.tasks ??= []);
      let count = 0;
      for (const item of command.items) {
        if (item.job) find(workspace, item.job);
        if (
          tasks.some(
            (task) =>
              task.title === item.title &&
              task.job === item.job &&
              ["Open", "Paused"].includes(task.state),
          )
        )
          continue;
        if (tasks.length >= 250)
          throw new Problem("Remove completed tasks before adding more.");
        tasks.push({
          ...item,
          id: randomUUID(),
          state: "Open",
          created: iso(),
        });
        count++;
      }
      result.notice = `${count} new tasks in Today.`;
      break;
    }
    case "taskState": {
      const task = workspace.tasks?.find((item) => item.id === command.task);
      if (!task) throw new Problem("Task not found.");
      if (command.state === "Remove")
        workspace.tasks = workspace.tasks?.filter(
          (item) => item.id !== task.id,
        );
      else {
        task.state = command.state;
        task.completed = task.state === "Done" ? iso() : undefined;
      }
      break;
    }
    case "benchmark":
      workspace.rates = command.rates;
      break;
    case "moreMap":
      if (!workspace.preferences.catalog || !workspace.mapPage?.cursor)
        throw new Problem("Enable Map and run a new search first.");
      await reserve(owner, "Map", 1, 20, 120, 3600);
      result.notice = await scanMap(workspace, true);
      break;
    case "scan":
      await reserve(owner, "Search", 1, identity.local ? 65 : 12, 300, 3600);
      await scan(workspace, undefined, owner);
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
      if (command.ai && (job?.source === "Telegram" || job?.viaTelegram))
        throw new Problem("Forwarded messages use local chat only.");
      const response = command.ai
        ? await askAssistant(owner, command.prompt, {
            evidence: workspace.profile.confirmed
              ? minimize(
                  candidateFacts(workspace.profile),
                  workspace.profile.name,
                ).slice(0, 9000)
              : "",
            role: job?.title,
            description: minimize(job?.description || "").slice(0, 8000),
            previous: workspace.chat
              .filter((item) => item.cloud)
              .slice(-3)
              .map((item) => [
                minimize(item.prompt).slice(0, 600),
                minimize(item.response).slice(0, 1200),
              ]),
          })
        : localAnswer(workspace, command.prompt, job);
      workspace.chat = [
        ...workspace.chat,
        { prompt: command.prompt, response, at: iso(), cloud: command.ai },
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
        await disconnectTelegram(owner);
        return { snapshot: await snapshot(identity, cleared, next) };
      }
      workspace.chat = [];
      if (command.scope === "jobs") {
        workspace.jobs = [];
        delete workspace.tasks;
        delete workspace.mapPage;
        delete workspace.feeds;
        delete workspace.exportFiles;
        delete workspace.mailSeen;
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
      const direct = await jobAction(identity, workspace, current, command);
      if (direct) return direct;
    }
  }
  const saved = await save(owner, current, workspace, reschedule);
  result.snapshot = await snapshot(identity, workspace, saved);
  return result;
}
