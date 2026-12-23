import { hasApplied, pending } from "../domain/application.ts";
import {
  addEvent,
  draftBudget,
  iso,
  Problem,
  type Job,
  type Workspace,
} from "../domain/workspace.ts";
import {
  boardKey,
  fetchPosting,
  queueDraft,
  refreshTracked,
  scan,
} from "./discovery.ts";
import { buildKit } from "./kit.ts";
import { contextFor, research, researchUrl } from "./research.ts";
import { earlyCareer } from "../domain/eligibility.ts";
import { evaluate } from "../domain/evaluation.ts";
import { claimWork, deferWork, load, reserve, save } from "./store.ts";

export async function prepareNext(
  owner: string,
  workspace: Workspace,
  fetchLatest = fetchPosting,
) {
  if (
    workspace.sample ||
    !workspace.profile.confirmed ||
    !workspace.preferences.autoDraft ||
    draftBudget(workspace).resume
  )
    return;
  const job = workspace.jobs.find(
    (item) =>
      item.automation?.state === "queued" &&
      (!item.automation.retry || item.automation.retry <= iso()),
  );
  if (!job) return;
  if (
    hasApplied(job) ||
    pending(job) ||
    job.stage === "Hidden" ||
    job.stage === "Ready" ||
    job.source === "Sample"
  ) {
    delete job.automation;
    return;
  }
  const attempts = (job.automation?.attempts ?? 0) + 1;
  try {
    if (
      job.incomplete &&
      job.board &&
      !workspace.preferences.boards.some(
        (board) => boardKey(board) === boardKey(job.board!),
      )
    ) {
      job.automation = {
        state: "review",
        reason: "The source is no longer selected.",
      };
      return job;
    }
    if (
      job.board &&
      (job.board.provider === "Greenhouse" || job.incomplete) &&
      job.remoteId
    ) {
      const current = await fetchLatest(job.board, job.remoteId);
      refreshTracked(workspace, job, current);
      if (job.automation?.state === "review") return job;
      job.questions = current.questions;
      const fit = evaluate(job, workspace.profile, workspace.preferences);
      if (
        (workspace.preferences.earlyTech && !earlyCareer(job)) ||
        fit.score < workspace.preferences.minimumFit
      ) {
        job.automation = {
          state: "review",
          reason: "The full posting does not match your current search.",
        };
        return job;
      }
    }
    queueDraft(workspace, job);
    if (job.automation?.state !== "queued") return job;
    if (job.kits.length >= 20)
      throw new Problem("Version limit reached. Review the latest draft.");
    await reserve(owner, "PDF", 1, 60, 3000, 3600);
    if (
      workspace.preferences.researchBeforeDraft &&
      job.source !== "Telegram" &&
      !job.viaTelegram &&
      researchUrl(job) &&
      !contextFor(job)
    ) {
      const other = workspace.jobs.find(
        (item) => item.company === job.company && contextFor(item),
      );
      if (other) job.research = other.research;
      else {
        try {
          await reserve(owner, "Research", 1, 12, 200, 3600);
          job.research = await research(job);
        } catch {
          addEvent(
            job,
            "note",
            "Company sources unavailable. Prepared from the JD only.",
          );
        }
      }
    }
    const kit = await buildKit(
      workspace,
      job,
      workspace.preferences.freeAI ? owner : undefined,
      undefined,
      true,
    );
    if (
      Buffer.byteLength(JSON.stringify(workspace)) +
        Buffer.byteLength(JSON.stringify(kit)) >
      11950000
    )
      throw new Problem(
        "Storage full. Export and clear older jobs, then draft again.",
      );
    job.kits.unshift(kit);
    const budget = draftBudget(workspace);
    workspace.draftUsage = { date: budget.date, count: budget.used + 1 };
    job.stage = "Drafted";
    job.automation = { state: "prepared" };
    addEvent(
      job,
      "draft",
      `${kit.engine}: prepared for your review. Not submitted.`,
    );
  } catch (error) {
    const quota = error instanceof Problem && error.status === 429;
    const temporary = !(error instanceof Problem) || error.status >= 500;
    const reason =
      error instanceof Problem
        ? error.message
        : "Source or document processing unavailable.";
    if (error instanceof Problem && error.status === 410) job.closed = true;
    job.automation =
      quota || (temporary && attempts < 4)
        ? {
            state: "queued",
            reason,
            attempts,
            retry: iso(
              quota
                ? (Math.floor(Date.now() / 3600000) + 1) * 3600000
                : Date.now() + 30000 * 2 ** (attempts - 1),
            ),
          }
        : { state: "review", reason, attempts };
  }
  return job;
}

export async function runDue(
  notify?: (owner: string, job: Job) => Promise<void>,
) {
  for (let count = 0; count < 12; count++) {
    const claim = await claimWork();
    if (!claim) return;
    const { owner, lease } = claim;
    try {
      const { payload, revision } = await load(owner);
      if (claim.scan && payload.preferences.interval)
        await scan(payload, undefined, owner);
      const job = claim.scan ? undefined : await prepareNext(owner, payload);
      await save(owner, revision, payload, claim.scan, lease);
      if (job && job.automation?.state !== "queued") await notify?.(owner, job);
    } catch {
      await deferWork(owner, lease);
      console.warn(
        "A background update was deferred. No application was sent.",
      );
    }
  }
}
