import test from "node:test";
import assert from "node:assert/strict";
import {
  applicationDraft,
  assertCurrent,
  draftFiles,
  draftIssues,
  publicPacket,
} from "../src/domain/public-kit.ts";
import { sensitive } from "../src/domain/evaluation.ts";
import { emptyWorkspace } from "../src/domain/workspace.ts";
import { agentState, planReview, rankedJobs } from "../src/domain/job-agent.ts";
import {
  captureOpening,
  captureSchema,
  employers,
  parseOpenings,
  publicDetail,
  publicFeed,
} from "../src/domain/public-jobs.ts";

const role = {
  id: 123,
  internal_job_id: 45,
  title: "Data Intern",
  location: { name: "Bengaluru, India" },
  absolute_url: "https://stripe.com/jobs/search?gh_jid=123",
  updated_at: "2025-11-20T00:00:00Z",
  content:
    "&lt;p&gt;Build Python &amp;amp; SQL reports.&lt;/p&gt;<script>hidden text</script>",
};

test("public index keeps distinct listed jobs, not raw descriptions, expired rows or redirected destinations", () => {
  const board = employers[0];
  const feed = parseOpenings(board, {
    jobs: [
      role,
      role,
      { ...role, id: 456 },
      { ...role, internal_job_id: null },
      {
        ...role,
        id: 333,
        absolute_url: "https://stripe.com/jobs/search?gh_jid=333",
        application_deadline: "2020-01-02",
      },
      {
        ...role,
        id: 789,
        absolute_url: "https://stripe.com.example.org/jobs/search?gh_jid=789",
      },
    ],
  });
  assert.equal(feed.jobs.length, 1);
  const job = feed.jobs[0];
  assert.equal(job.india, true);
  assert.equal(job.level, "Internship");
  assert.ok(job.skills.includes("Python"));
  assert.doesNotMatch(
    JSON.stringify(feed),
    /reports|script|content|internal_job_id/,
  );
  assert.deepEqual(
    parseOpenings(board, { jobs: [{ ...role, content: undefined }] }, feed)
      .jobs,
    feed.jobs,
  );
  const remote = { ...role, location: { name: "Remote - US" } };
  assert.equal(
    parseOpenings(board, { jobs: [remote] }, feed).jobs[0].india,
    false,
  );
  assert.deepEqual(parseOpenings(board, { jobs: [] }, feed).jobs, []);
});

test("the search agent queues only fresh, eligible, distinct jobs within the daily review limit", () => {
  const now = Date.parse("2026-06-10T12:00:00Z");
  const checked = new Date(now).toISOString();
  const [job] = parseOpenings(employers[0], { jobs: [role] }).jobs;
  const make = (id: number) => ({
    ...job,
    posted: checked,
    key: `stripe-${id}`,
  });
  const feed = {
    slug: "stripe",
    checked,
    jobs: [
      make(1),
      make(2),
      { ...make(3), india: false },
      { ...make(4), skills: [] },
      { ...make(5), title: "Sales Data Intern" },
      { ...make(6), posted: "" },
      { ...make(7), level: "" as const },
      make(8),
      make(8),
      make(9),
      make(10),
    ],
  };
  const idle = agentState.parse({});
  assert.equal(planReview(idle, [feed], [], [], now), idle);
  const state = agentState.parse({
    rules: {
      enabled: true,
      query: "security, data",
      location: "Pune, Bangalore",
      exclude: "sales",
      minimum: 50,
      daily: 2,
      posted: "24 hours",
    },
    dismissed: ["stripe-1"],
  });
  assert.equal(planReview(state, [feed], [], [], now), state);
  const stale = { ...feed, checked: "2026-06-09T12:00:00Z" };
  assert.deepEqual(planReview(state, [stale], job.skills, [], now).queue, []);
  const planned = planReview(state, [feed], job.skills, ["stripe-2"], now);
  assert.deepEqual(planned.queue, ["stripe-8", "stripe-9"]);
  assert.deepEqual(
    planReview(planned, [feed], job.skills, ["stripe-8"], now).queue,
    ["stripe-9"],
  );
  assert.deepEqual(state.queue, []);
  assert.equal(
    rankedJobs([make(1)], state.rules, [], now + 86400001).length,
    0,
  );
});

test("local kits use confirmed evidence, a live matching ID and non-sensitive prompts only", async (context) => {
  const job = parseOpenings(employers[0], { jobs: [role] }).jobs[0];
  context.mock.method(
    globalThis,
    "fetch",
    async (url: string, init: RequestInit) => {
      assert.equal(
        url,
        "https://boards-api.greenhouse.io/v1/boards/stripe/jobs/123?questions=true",
      );
      assert.equal(init.body, undefined);
      return Response.json({
        ...role,
        content: "We require Python. Kubernetes is a bonus. Build SQL reports.",
        questions: [
          "Why this role?",
          "Why do you need visa sponsorship?",
          "Resume/CV",
          "Please type your name to accept the NDA",
          "LinkedIn Profile",
        ].map((label) => ({
          label,
          required: true,
          fields: [{ type: "textarea" }],
        })),
      });
    },
  );
  const entry = await publicDetail(job, AbortSignal.timeout(3000), true);
  assert.ok(entry);
  const profile = {
    ...emptyWorkspace().profile,
    name: "Test Applicant",
    email: "applicant@example.org",
    cv: "Projects\nBuilt a Python report for our student club.\nNo experience with Kubernetes.",
  };
  assert.throws(() => applicationDraft(entry, profile), /Review/);
  profile.confirmed = true;
  profile.links = "https://linkedin.com/in/example";
  const draft = applicationDraft(entry, profile);
  assert.match(draft.docs.Resume, /Data Intern at Stripe/);
  assert.doesNotMatch(draft.docs.Resume, /Kubernetes/);
  assert.match(draft.answers[0].answer, /Stripe/);
  assert.equal(draft.answers[1].answer, "");
  assert.equal(draft.answers.length, 4);
  assert.equal(sensitive(draft.answers[2].prompt), true);
  assert.equal(sensitive("Current CTC in INR"), true);
  assert.equal(draft.answers[3].answer, profile.links);
  assert.match(draftFiles(draft, profile)["Interview.txt"], /Data Intern/);
  assert.throws(
    () => publicPacket(draft, profile, entry, true, false),
    /Confirm/,
  );
  assert.throws(
    () => assertCurrent(draft, { ...entry, questions: [] }),
    /changed/,
  );
  assert.throws(
    () => assertCurrent(draft, { ...entry, description: "New description" }),
    /changed/,
  );
  assert.throws(() => assertCurrent(draft, null), /closed/);
  const contactOnly = publicPacket(draft, profile, entry, false, true);
  assert.equal(contactOnly.target, role.absolute_url);
  assert.equal(contactOnly.answers?.length, 0);
  assert.equal(contactOnly.pdf, undefined);
  draft.answers[1].answer = "confidential";
  const packet = publicPacket(draft, profile, entry, true, true);
  assert.equal(packet.answers?.length, 1);
  assert.doesNotMatch(JSON.stringify(packet), /confidential|Kubernetes/);
  draft.docs.Resume += "\nKubernetes expert with 99 projects";
  assert.ok(draftIssues(draft, profile).length);
  assert.throws(() => draftFiles(draft, profile), /unsupported/);
  assert.throws(
    () =>
      applicationDraft(
        {
          ...entry,
          description: "Do not use AI for this application. Build reports.",
        },
        profile,
      ),
    /restricts/,
  );
  assert.throws(
    () =>
      applicationDraft(
        { ...entry, job: { ...entry.job, url: "https://example.org/" } },
        profile,
      ),
    /confirmed/,
  );
});

test("manual job intake deduplicates tracking links, never fetches a pasted URL and never stages fields", async (context) => {
  const requests = context.mock.method(globalThis, "fetch", () => {
    throw new Error("unexpected request");
  });
  const listing = {
    company: "Example Labs",
    title: "Software Intern",
    location: "Remote India",
    deadline: "",
    description: "Create and test Python reports with our engineering team.",
    url: "https://careers.example.org/jobs?job=14&utm_medium=alert",
    prompts: "Describe a project *",
  };
  const job = await captureOpening(listing);
  for (const url of [
    "",
    "https:",
    "example.org",
    "https://user@example.org/jobs",
  ]) {
    assert.equal(captureSchema.safeParse({ ...listing, url }).success, false);
  }
  const same = await captureOpening({
    ...listing,
    url: "https://careers.example.org/jobs?job=14",
  });
  assert.equal(job.key, same.key);
  const other = await captureOpening({
    ...listing,
    url: "https://careers.example.org/jobs?job=15",
  });
  assert.notEqual(job.key, other.key);
  await assert.rejects(
    captureOpening({ ...listing, url: "javascript:void(0)" }),
  );
  const detail = await publicDetail(job, AbortSignal.timeout(1000), true);
  assert.ok(detail);
  const profile = {
    ...emptyWorkspace().profile,
    name: "Test Candidate",
    email: "test@example.org",
    confirmed: true,
    cv: "Projects\nBuilt dependable Python reporting tools.",
  };
  const draft = applicationDraft(detail, profile);
  assert.equal(draft.answers[0].required, true);
  assert.match(draft.docs.Resume, /Example Labs/);
  assert.throws(
    () => publicPacket(draft, profile, detail, true, true),
    /Manual/,
  );
  assert.equal(requests.mock.callCount(), 0);
});

test("job details request only the public ID and decline removed or changed destinations", async (context) => {
  const requests: string[] = [];
  context.mock.method(
    globalThis,
    "fetch",
    async (url: string, init: RequestInit) => {
      assert.equal(init.credentials, "omit");
      assert.equal(init.body, undefined);
      requests.push(url);
      if (requests.length === 1) return Response.json({ jobs: [role] });
      if (requests.length === 2) return Response.json(role);
      if (requests.length === 3)
        return Response.json({
          ...role,
          absolute_url: "https://example.org/job",
        });
      return new Response(null, { status: 404 });
    },
  );
  const signal = AbortSignal.timeout(3000);
  const [job] = (await publicFeed(employers[0], signal)).jobs;
  assert.equal(
    (await publicDetail(job, signal))?.description,
    "Build Python & SQL reports.",
  );
  assert.equal(await publicDetail(job, signal), null);
  assert.equal(await publicDetail(job, signal), null);
  assert.equal(
    requests[1],
    "https://boards-api.greenhouse.io/v1/boards/stripe/jobs/123",
  );
});
