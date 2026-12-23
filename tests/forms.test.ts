import test from "node:test";
import assert from "node:assert/strict";
import {
  confirmDestination,
  googleForm,
  formTarget,
} from "../src/domain/forms.ts";
import { sampleWorkspace } from "../src/domain/sample.ts";
import { formPacket } from "../src/server/handoff.ts";
import { buildKit } from "../src/server/kit.ts";
import { digest } from "../src/server/render.ts";
import { pdf } from "../src/server/documents.ts";
import { approvedPublicForm, publicSite } from "../extension/form.js";
import { employers } from "../src/domain/public-jobs.ts";

test("the public helper accepts only the named Rolelane page and the original employer job", () => {
  const packet = {
    version: "stripe-42",
    target: "https://stripe.com/jobs/search?gh_jid=42",
  };
  assert.equal(
    approvedPublicForm(publicSite + "#stripe-42", packet, employers),
    true,
  );
  for (const page of [
    "https://cysecprp.github.io/other-project/",
    publicSite + "other/",
    "http://127.0.0.1:3000/",
  ]) {
    assert.equal(approvedPublicForm(page, packet, employers), false);
  }
  assert.equal(
    approvedPublicForm(
      publicSite,
      { ...packet, version: "stripe-55" },
      employers,
    ),
    false,
  );
  assert.equal(
    approvedPublicForm(publicSite, { ...packet, pdf: {} }, employers),
    false,
  );
  assert.equal(
    approvedPublicForm(
      publicSite,
      { ...packet, target: packet.target + "&next=other" },
      employers,
    ),
    false,
  );
});

test("form handoff binds the latest verified application, skips sensitive answers and does not submit", async () => {
  const workspace = sampleWorkspace();
  workspace.sample = false;
  const job = workspace.jobs[0];
  job.source = "Manual";
  job.stage = "Drafted";
  job.events = [];
  job.formUrl = "https://docs.google.com/forms/d/e/example/viewform";
  job.questions = [
    {
      prompt: "Salary expectation",
      required: true,
      limit: 0,
      unit: "words",
      answer: "",
    },
  ];
  const kit = await buildKit(workspace, job);
  job.kits = [kit];
  kit.docs.questions.push(
    {
      ...kit.docs.questions[0],
      prompt: "Describe a project",
      answer: "Built Python tools.",
    },
    {
      ...kit.docs.questions[0],
      prompt: "Why do you need visa sponsorship?",
      answer: "private",
    },
  );
  kit.docs.questions[0].answer = "confidential";
  assert.ok(googleForm(job.formUrl));
  assert.equal(
    googleForm(
      "https://docs.google.com.example.org/forms/d/e/example/viewform",
    ),
    false,
  );
  await assert.rejects(
    formPacket("owner", workspace, job, kit.id, true),
    /Verify/,
  );
  job.verifiedAt = new Date().toISOString();
  const packet = await formPacket("owner", workspace, job, kit.id, true);
  assert.equal(packet.pdf, undefined);
  assert.doesNotMatch(JSON.stringify(packet), /confidential/);
  assert.equal(packet.fields.email, workspace.profile.email);
  assert.deepEqual(packet.answers, [
    { prompt: "describe a project", value: "Built Python tools." },
  ]);
  for (const link of [
    "https://demo.wd3.myworkdayjobs.com/en-US/Careers/job/Pune/Intern_123",
    "https://apply.workable.com/demo/j/123/apply/",
    "https://example.recruitee.com/o/test/c/new",
    "https://jobs.smartrecruiters.com/demo/123",
  ]) {
    assert.equal(
      formTarget({ ...job, formUrl: undefined, applyUrl: link }),
      link,
    );
  }
  assert.equal(
    formTarget({
      ...job,
      formUrl: undefined,
      applyUrl:
        "https://demo.wd3.myworkdayjobs.com.example.org/Careers/job/abc",
    }),
    undefined,
  );
  assert.equal(job.stage, "Drafted");
  const changed = "https://docs.google.com/forms/d/e/changed/viewform";
  assert.throws(() => confirmDestination(job, changed), /short link/);
  await assert.rejects(
    formPacket("owner", workspace, { ...job, formUrl: changed }, kit.id, false),
    /changed/,
  );
  delete job.formUrl;
  job.applyUrl = "https://jobs.lever.co/example/abc/apply";
  await assert.rejects(
    formPacket("owner", workspace, job, kit.id, true),
    /changed/,
  );
  const next = await buildKit(workspace, job);
  job.kits.unshift(next);
  const attached = await formPacket("owner", workspace, job, next.id, true);
  assert.equal(
    attached.pdf?.digest,
    digest(await pdf(next.docs.Resume, next.docs.style, next.created)),
  );
  assert.equal(
    formTarget({ ...job, applyUrl: "https://www.linkedin.com/jobs/view/123" }),
    undefined,
  );
  workspace.profileVersion++;
  await assert.rejects(
    formPacket("owner", workspace, job, next.id, true),
    /changed/,
  );
});
