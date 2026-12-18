import test from "node:test";
import assert from "node:assert/strict";
import { gapsFor, localAnswer, replySuggestion } from "../src/domain/coach.ts";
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
