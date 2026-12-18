import test from "node:test";
import assert from "node:assert/strict";
import {
  developmentPlan,
  interviewSignals,
  retrospective,
  gapsFor,
  localAnswer,
  replySuggestion,
} from "../src/domain/coach.ts";
import { sampleWorkspace } from "../src/domain/sample.ts";
import { evaluate } from "../src/domain/evaluation.ts";
import { buildKit } from "../src/server/kit.ts";

test("sample search surfaces useful evidence and reviewable sample documents", async () => {
  const workspace = sampleWorkspace();
  const job = workspace.jobs[0];
  const fit = evaluate(job, workspace.profile, workspace.preferences);
  assert.ok(fit.score >= 90);
  assert.ok(gapsFor(workspace).some(([term]) => term === "Terraform"));
  assert.match(localAnswer(workspace, "Interview prep", job), /Cloudflare/);
  const kit = await buildKit(workspace, job);
  assert.ok(kit.audit.Resume.checks.every((check) => check.pass));
  assert.match(kit.docs["Cover letter"], /Cloudflare/);
});

test("ambiguous reply text proposes no outcome", () => {
  assert.equal(
    replySuggestion("Please complete the assessment."),
    "Assessment",
  );
  assert.equal(
    replySuggestion("Unfortunately after your assessment ..."),
    null,
  );
  assert.equal(replySuggestion("Thank you for applying."), null);
});

test("development effort changes milestone due dates and outcomes use archived evidence only", async () => {
  const workspace = sampleWorkspace();
  const slow = developmentPlan(workspace, "Terraform", 2, 0);
  const fast = developmentPlan(workspace, "Terraform", 10, 0);
  assert.equal(fast.length, 4);
  assert.ok(slow[3].due > fast[3].due);
  assert.equal(
    interviewSignals("Unpaid weekend assignment with a clawback.").length,
    3,
  );
  const job = workspace.jobs[0];
  job.kits = [await buildKit(workspace, job)];
  job.submittedKit = job.kits[0].id;
  job.events = [
    { stage: "Applied", type: "stage", at: "2026-01-01", text: "" },
    { stage: "Rejected", type: "stage", at: "2026-01-05", text: "" },
  ];
  workspace.profile.cv += "\nTerraform";
  const report = retrospective({ ...workspace, jobs: [job] });
  assert.equal(report.rejectionDays, 4);
  assert.ok(report.patterns.some(([skill]) => skill === "Terraform"));
  assert.match(report.calibration, /Not enough/);
});
