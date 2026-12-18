import assert from "node:assert/strict";
import test from "node:test";
import {
  reviewMail,
  pipelineRows,
  gmailMessages,
} from "../src/domain/inbox.ts";
import { emptyWorkspace, newJob } from "../src/domain/workspace.ts";
import { execute } from "../src/server/actions.ts";
import { load } from "../src/server/store.ts";
import { parseExport } from "../src/server/companion.ts";
import { exchange, markdownRows } from "../src/domain/exchange.ts";

test("companion accepts only opted-in job files and never turns mail into a stage change", async () => {
  const workspace = emptyWorkspace();
  const source = JSON.stringify({
    results: [
      {
        title: "Cloud Intern",
        url: "https://example.org/jobs/123",
        company: "Example",
        location: "Pune",
        description: "Build reporting tools using Python for the product team.",
      },
    ],
  });
  assert.equal(
    (await parseExport(workspace, "results.json", source)).length,
    0,
  );
  workspace.preferences.readExports = true;
  assert.equal(
    (await parseExport(workspace, "results.json", source)).length,
    1,
  );
  assert.deepEqual(await parseExport(workspace, "../results.json", source), []);
  assert.deepEqual(await parseExport(workspace, "applications.md", source), []);
  assert.deepEqual(
    await parseExport(
      workspace,
      "linkedin-alert.eml",
      "Subject: Offer\r\n\r\nWe are pleased to offer the position.",
    ),
    [],
  );
});

test("Career-Ops and AI Job Search checklist, seen-map and history interoperate without turning skipped rows into applications", async () => {
  const url = "https://example.org/jobs/123";
  const jobs = pipelineRows(
    `## Pending\n- [ ] ${url} | Demo | Data Intern | Pune | 4 LPA\n- [x] https://example.org/done | Already | Closed`,
  );
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].title, "Data Intern");
  assert.equal(jobs[0].location, "Pune");
  assert.equal(
    pipelineRows(
      JSON.stringify({
        seen: { key: { url, title: "Developer", company: "Demo" } },
      }),
    )[0].company,
    "Demo",
  );
  const table =
    "| # | Date | Company | Via | Role | Score | Status | PDF | Report | Notes |\n|---|---|---|---|---|---|---|---|---|---|\n| 1 | 2026-01-01 | Demo | | Intern | | Applied | | | |\n| 2 | 2026-01-01 | Sample | | Trainee | | SKIP | | | |";
  const identity = { owner: "exchange", email: "", local: true };
  await load(identity.owner, emptyWorkspace);
  await execute(identity, 0, { action: "importHistory", csv: table });
  await execute(identity, 1, {
    action: "importHistory",
    csv: "company,role,status,date\nOther,Analyst,hired,2026-01-01",
  });
  const { payload } = await load(identity.owner);
  assert.deepEqual(
    payload.jobs.map((job) => job.stage),
    ["Applied", "Accepted"],
  );
  assert.equal(
    markdownRows(exchange(payload, "Career-Ops tracker").content).length,
    2,
  );
  assert.match(exchange(payload, "AI Job Search tracker").content, /hired/);
});

test("mail intake stays local until confirmation, does not guess ambiguous results or replay them", async () => {
  const workspace = emptyWorkspace();
  const job = newJob({
    id: "role",
    source: "Manual",
    company: "Example Labs",
    title: "Data Intern",
    description: "Build data tools for this team.",
    location: "Pune",
    url: "",
    salary: "",
    deadline: "",
    mode: "Hybrid",
    type: "Internship",
    added: "",
    published: "",
    questions: [],
  });
  job.stage = "Applied";
  job.events.push({
    at: "2026-01-01",
    stage: "Applied",
    text: "",
    type: "stage",
  });
  workspace.jobs = [job];
  const owner = {
    owner: "mail-confirm",
    email: "applicant@example.org",
    local: true,
  };
  await load(owner.owner, () => workspace);
  const mail =
    "Subject: Example Labs update\r\nMessage-ID: <mock@example.org>\r\nDate: Thu, 1 Jan 2026 10:00:00 +0000\r\n\r\nWe invite you to interview. Confidential body.";
  const alert =
    "Subject: Jobs\r\nContent-Type: text/html\r\n\r\n<a href='https://www.linkedin.com/comm/jobs/view/123456?tracking=private'>Role</a>";
  const result = await reviewMail(workspace, [mail, mail, alert, alert]);
  assert.equal(job.stage, "Applied");
  assert.equal(result.leads.length, 1);
  assert.equal(
    result.leads[0].url,
    "https://www.linkedin.com/jobs/view/123456",
  );
  assert.equal(result.changes.length, 1);
  assert.doesNotMatch(JSON.stringify(result), /Confidential|tracking/);
  assert.equal(
    (
      await reviewMail({ ...workspace, jobs: [job, { ...job, id: "other" }] }, [
        mail,
      ])
    ).changes.length,
    0,
  );
  await execute(owner, 0, {
    action: "mailReview",
    confirm: true,
    changes: result.changes,
  });
  const { payload } = await load(owner.owner);
  assert.equal(payload.jobs[0].stage, "Interview");
  assert.equal((await reviewMail(payload, [mail])).changes.length, 0);
});

test("pipeline imports accept saved structured exports only, and Gmail checks the account first", async () => {
  assert.equal(
    pipelineRows(
      "company,role,url\nExample,Developer,https://example.org/jobs/123",
    )[0].title,
    "Developer",
  );
  assert.equal(
    pipelineRows(
      '[{"company":"Example","title":"Intern","url":"https://example.org/jobs/1"}]',
    ).length,
    1,
  );
  assert.equal(
    pipelineRows("| Example | Intern | https://example.org/jobs/2 |")[0]
      .company,
    "Example",
  );
  await assert.rejects(
    gmailMessages("test@example.org", "mock", "2026-01-01", async () =>
      Response.json({ emailAddress: "other@example.org" }),
    ),
    /Wrong/,
  );
});
