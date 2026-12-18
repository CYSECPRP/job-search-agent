import assert from "node:assert/strict";
import test from "node:test";
import {
  compose,
  dispatch,
  emailRoute,
  envelope,
} from "../src/server/submission.ts";
import { buildKit } from "../src/server/kit.ts";
import { load } from "../src/server/store.ts";
import { emptyWorkspace, newJob } from "../src/domain/workspace.ts";

const to = "hiring@example.org",
  from = "applicant@example.org";
const listing = {
  company: "Example",
  title: "Cloud Intern",
  url: "https://example.org/jobs/one",
};
async function prepare(owner: string) {
  const workspace = emptyWorkspace();
  workspace.profile = {
    ...workspace.profile,
    confirmed: true,
    name: "Example Candidate",
    email: from,
    cv: "Experience\nMaintained Python automation workflows and reported test results.",
  };
  const job = newJob({
    ...listing,
    description: `Python automation. Send applications to ${to}`,
    id: "one",
    salary: "",
    type: "Internship",
    mode: "Hybrid",
    deadline: "",
    location: "Pune",
    source: "Manual",
    added: "",
    published: "",
    questions: [],
  });
  job.kits.push(await buildKit(workspace, job));
  job.stage = "Ready";
  workspace.jobs.push(job);
  await load(owner, () => workspace);
  const mail = await envelope(
    owner,
    0,
    workspace,
    job,
    from,
    to,
    Date.now() + 300000,
    "unit test",
  );
  return { job, workspace, mail };
}

test("approval binds exact content, route and expiry", async () => {
  const { job, workspace, mail } = await prepare("editor");
  assert.equal(
    (
      await envelope(
        "editor",
        3,
        workspace,
        job,
        from,
        to,
        mail.expires,
        "unit test",
      )
    ).seal,
    mail.seal,
  );
  const raw = (await compose(mail)).toString();
  assert.match(raw, /To: hiring@example.org/);
  assert.match(raw, /Resume\.pdf/);
  assert.match(raw, /Cover-letter\.pdf/);
  const route = { ...listing, to, expires: "2099-01-01" };
  assert.ok(emailRoute(job, [route]));
  assert.equal(
    emailRoute(job, [{ ...route, to: "other@example.org" }]),
    undefined,
  );
  job.kits[0].docs.body += " Changed.";
  const changed = await envelope(
    "editor",
    0,
    workspace,
    job,
    from,
    to,
    mail.expires,
    "unit test",
  );
  const never = async () => {
    throw new Error("Unexpected send");
  };
  await assert.rejects(
    dispatch("editor", 0, workspace, job, changed, mail.seal, never),
    /changed/,
  );
  await assert.rejects(
    dispatch(
      "editor",
      0,
      workspace,
      job,
      { ...mail, expires: 0 },
      mail.seal,
      never,
    ),
    /expired/,
  );
  assert.equal((await load("editor")).revision, 0);
});

test("racing requests cause one delivery attempt, not a false employer receipt", async () => {
  const { workspace, mail } = await prepare("race");
  let sends = 0;
  const attempts = await Promise.allSettled(
    [structuredClone(workspace), structuredClone(workspace)].map((copy) =>
      dispatch("race", 0, copy, copy.jobs[0], mail, mail.seal, async () => {
        sends++;
        return { state: "sent", receipt: "fake-id" };
      }),
    ),
  );
  assert.equal(sends, 1);
  assert.equal(
    attempts.filter((result) => result.status === "fulfilled").length,
    1,
  );
  const saved = (await load("race")).payload.jobs[0];
  assert.equal(saved.submission?.state, "sent");
  assert.equal(saved.stage, "Ready");
});

test("an ambiguous delivery is durably held for manual reconciliation", async () => {
  const { workspace, job, mail } = await prepare("timeout");
  await assert.rejects(
    dispatch("timeout", 0, workspace, job, mail, mail.seal, async () => {
      throw new Error("offline");
    }),
    /unknown/,
  );
  const held = (await load("timeout")).payload;
  assert.equal(held.jobs[0].submission?.state, "unknown");
  await assert.rejects(
    envelope(
      "timeout",
      1,
      held,
      held.jobs[0],
      from,
      to,
      mail.expires,
      "unit test",
    ),
    /unresolved/,
  );
});
