import test from "node:test";
import assert from "node:assert/strict";
import {
  day,
  draftBudget,
  emptyWorkspace,
  newJob,
} from "../src/domain/workspace.ts";
import { claimWork, load, save, asOwner } from "../src/server/store.ts";
import { prepareNext, runDue } from "../src/server/automation.ts";
import { queueDraft } from "../src/server/discovery.ts";

function fixture() {
  const workspace = emptyWorkspace();
  Object.assign(workspace.profile, {
    name: "Demo Applicant",
    email: "demo@example.org",
    confirmed: true,
    cv: "Projects\nBuilt Python tools for software testing.",
  });
  const job = newJob({
    company: "Demo",
    title: "Software intern",
    type: "Internship",
    mode: "Hybrid",
    location: "Pune",
    description: "Use Python to test applications for this team.",
    salary: "",
    deadline: "",
    url: "",
    added: "",
    published: "",
    id: "one",
    source: "Manual",
    questions: [],
  });
  workspace.jobs.push(job);
  queueDraft(workspace, job);
  return workspace;
}

test("a persisted queue runs without a board timer, survives expiry and cannot approve, send or duplicate", async () => {
  const { payload } = await load("background", fixture);
  await save("background", 0, payload);
  const first = (await claimWork())!;
  assert.equal(first.scan, false);
  assert.equal(await claimWork(), undefined);
  await asOwner(first.owner, (query) =>
    query(
      "update job_agent.workspaces set lease_until=now()-interval '1 minute'",
    ),
  );
  await assert.rejects(
    save(first.owner, 1, payload, false, first.lease),
    /changed/,
  );
  await Promise.all([runDue(), runDue()]);
  const { payload: stored } = await load(first.owner);
  const job = stored.jobs[0];
  assert.equal(job.stage, "Drafted");
  assert.equal(job.kits.length, 1);
  assert.equal(job.submission, undefined);
  assert.equal(job.automation?.state, "prepared");
  assert.equal(await claimWork(), undefined);
});

test("a daily draft limit defers work until UTC reset while keeping the review queue intact", async () => {
  const { payload } = await load("limited", fixture);
  payload.preferences.dailyDraftLimit = 1;
  payload.jobs.push({
    ...structuredClone(payload.jobs[0]),
    id: "two",
    company: "Other",
  });
  await prepareNext("limited", payload);
  const budget = draftBudget(payload);
  assert.equal(budget.used, 1);
  assert.ok(budget.resume);
  assert.equal(draftBudget(payload, Date.now() + day).used, 0);
  assert.equal(await prepareNext("limited", payload), undefined);
  assert.equal(payload.jobs[1].automation?.state, "queued");
  assert.equal(payload.jobs[1].kits.length, 0);
  await save("limited", 0, payload);
  assert.equal(await claimWork(), undefined);
  payload.preferences.dailyDraftLimit = 2;
  await save("limited", 1, payload);
  await runDue();
  const next = (await load("limited")).payload;
  assert.equal(draftBudget(next).used, 2);
  assert.ok(
    next.jobs.every((job) => job.stage === "Drafted" && !job.submission),
  );
});

test("an imported senior posting is never automatically drafted", async () => {
  const workspace = fixture();
  const job = workspace.jobs[0];
  job.source = "Imported";
  job.title = "Senior Software Engineer";
  await prepareNext("other", workspace);
  assert.equal(job.automation?.state, "review");
  assert.equal(job.kits.length, 0);
});

test("transient failures retry, changed profile rules and submitted jobs are respected", async () => {
  const workspace = fixture();
  const job = workspace.jobs[0];
  job.board = { provider: "Greenhouse", slug: "example" };
  job.remoteId = "example";
  await prepareNext("other", workspace, async () => {
    throw new Error("offline");
  });
  assert.equal(job.automation?.attempts, 1);
  assert.ok(job.automation?.retry);
  delete job.board;
  workspace.preferences.excluded = "Demo";
  delete job.automation!.retry;
  await prepareNext("other", workspace);
  assert.equal(job.automation?.state, "review");
  job.stage = "Applied";
  job.events.push({ stage: "Applied", at: "", text: "", type: "stage" });
  job.automation = { state: "queued" };
  await prepareNext("other", workspace);
  assert.equal(job.kits.length, 0);
});
