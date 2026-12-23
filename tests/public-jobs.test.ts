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
import { indiaEligibility, techFamily } from "../src/domain/eligibility.ts";
import { emptyWorkspace } from "../src/domain/workspace.ts";
import { agentState, planReview, rankedJobs } from "../src/domain/job-agent.ts";
import {
  FeedLimit,
  indexDetail,
  indexedOpening,
  readIndexPage,
} from "../src/server/public-index.ts";
import {
  publicSources,
  sourceFor,
  sourceKey,
  sourceUrl,
} from "../src/domain/public-sources.ts";
import { parsePosting } from "../src/server/discovery.ts";
import {
  initialState,
  reconcilePage,
  refreshSources,
  visibleJobs,
} from "../src/server/index-state.ts";
import {
  captureOpening,
  captureSchema,
  employers,
  parseOpenings,
  publicDetail,
  publicFeed,
  pullIndex,
  trustedFeeds,
  validOpening,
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

test("the employer directory has unique provider identities separate from the extension", () => {
  const names = new Set(employers.map((item) => String(item.name)));
  for (const board of publicSources) {
    assert.equal(sourceFor(sourceKey(board)), board);
    assert.ok(!names.has(board.name), board.name);
    names.add(board.name);
    assert.equal(sourceUrl(board, "../jump"), undefined);
    if (board.provider !== "Portal")
      assert.ok(
        sourceUrl(
          board,
          board.provider === "Workday" ? "/job/Pune/Engineer_4123" : "123",
        ),
        board.name,
      );
  }
  assert.ok(names.size >= 100);
});

test("an employer-specific link accepts only the registered host, path and original ID", async (context) => {
  const board = sourceFor("Greenhouse:harnessinc")!;
  const link = "https://www.harness.io/company/jobs/apply?gh_jid=123";
  context.mock.method(globalThis, "fetch", async () =>
    Response.json({
      jobs: [
        { ...role, absolute_url: link },
        { ...role, id: 456, absolute_url: link },
        {
          ...role,
          id: 432,
          absolute_url:
            "https://www.harness.io.example.org/company/jobs/apply?gh_jid=432",
        },
      ],
    }),
  );
  const page = await readIndexPage(board);
  assert.deepEqual(
    page.jobs.map((item) => item.url),
    [link],
  );
  assert.equal(page.partial, true);
  assert.equal(
    sourceUrl(sourceFor("Ashby:tekion")!, "abc-123"),
    "https://jobs.ashbyhq.com/Tekion/abc-123",
  );
});

test("India tech discovery is independent of career stage and employer industry", () => {
  assert.equal(
    techFamily("Senior HR Associate", "We build software"),
    undefined,
  );
  assert.equal(techFamily("Senior Data Engineer", "", "Banking"), "Data & AI");
  assert.equal(techFamily("Staff Software Engineer"), "Software");
  assert.equal(
    techFamily("Apprentice", "Build software using Python"),
    "Software",
  );
  assert.equal(
    techFamily("Technical Recruiter", "Hire Python developers"),
    undefined,
  );
  assert.equal(
    techFamily("Payroll Analyst", "About us: We build software in Python"),
    undefined,
  );
  assert.equal(indiaEligibility("Mysuru", ""), "eligible");
  assert.equal(indiaEligibility("Remote", "Hiring across India"), "eligible");
  assert.equal(indiaEligibility("Remote", ""), "unconfirmed");
  assert.equal(indiaEligibility("Remote", "US only"), "excluded");
});

test("index IDs survive refresh and public employers do not inherit extension access", () => {
  const board = sourceFor("SmartRecruiters:Freshworks")!;
  const posting = parsePosting(board, {
    id: "932814",
    title: "Senior Data Engineer",
    country: "IN",
    location: "Chennai",
    descriptionPlain: "Build SQL and Python pipelines for our products.",
    jobUrl: "https://jobs.smartrecruiters.com/Freshworks/932814",
  })!;
  const job = indexedOpening(board, posting)!;
  assert.equal(job.level, "");
  assert.equal(
    job.key,
    indexedOpening(board, { ...posting, id: "another" })?.key,
  );
  assert.equal(validOpening(job), true);
  assert.equal(
    validOpening({ ...job, url: job.url + "?redirect=other" }),
    false,
  );
  assert.equal(
    indexedOpening(board, { ...posting, location: "Remote" }),
    undefined,
  );
  assert.equal(
    indexedOpening(board, { ...posting, title: "Field Sales Executive" }),
    undefined,
  );
  assert.doesNotMatch(JSON.stringify(job), /pipelines/);
  const detail = { job, description: posting.description, questions: [] };
  const profile = {
    ...emptyWorkspace().profile,
    confirmed: true,
    name: "Example Applicant",
    email: "test@example.org",
    cv: "Projects\nBuilt SQL and Python reporting tools.",
  };
  const draft = applicationDraft(detail, profile);
  assert.equal(draft.job.source, "SmartRecruiters");
  assert.throws(
    () => publicPacket(draft, profile, detail, true, true),
    /not approved/,
  );
});

test("index reader follows India pages, binds details to IDs and respects source limits", async (context) => {
  const board = sourceFor("SmartRecruiters:Freshworks")!;
  const row = {
    id: "72",
    name: "Staff Software Engineer",
    location: { city: "Pune", country: "in" },
  };
  context.mock.method(globalThis, "fetch", async (path: string) => {
    const url = new URL(path);
    assert.equal(url.hostname, "api.smartrecruiters.com");
    if (url.pathname.endsWith("/72"))
      return Response.json({
        ...row,
        jobAd: {
          sections: {
            description: {
              text: "Build and test software for India with Python.",
            },
          },
        },
      });
    assert.equal(url.searchParams.get("country"), "in");
    if (url.searchParams.get("offset") === "1")
      return new Response(null, {
        status: 429,
        headers: { "Retry-After": "3600" },
      });
    return Response.json({ content: [row], totalFound: 2 });
  });
  const page = await readIndexPage(board);
  assert.equal(page.next, 1);
  assert.equal(
    page.jobs[0].url,
    "https://jobs.smartrecruiters.com/Freshworks/72",
  );
  assert.match((await indexDetail(board, page.jobs[0]))!.description, /Python/);
  assert.equal(
    await indexDetail(board, { ...page.jobs[0], url: "https://example.org" }),
    null,
  );
  await assert.rejects(
    readIndexPage(board, page.next),
    (error) => error instanceof FeedLimit && error.after === 3600,
  );
});

test("live pages publish independently and incomplete reads cannot erase or re-date jobs", async () => {
  const fast = sourceFor("SmartRecruiters:Freshworks")!;
  const slow = sourceFor("Lever:paytm")!;
  const [job] = parseOpenings(employers[0], { jobs: [role] }).jobs;
  const order: string[] = [];
  const release = Promise.withResolvers<void>();
  await refreshSources(
    [slow, fast].map((board) => ({ board, state: initialState(board) })),
    async ({ board }, next) => {
      order.push(board.name);
      if (board === fast) release.resolve();
      else assert.equal(next.feed.status, "unavailable");
    },
    async (board) => {
      if (board === fast) return { jobs: [job] };
      await release.promise;
      throw new Error("offline");
    },
  );
  assert.deepEqual(order, [fast.name, slow.name]);
  const now = Date.parse("2026-06-10T12:00:00Z");
  const initial = reconcilePage(
    fast,
    initialState(fast),
    { jobs: [job, job] },
    now,
  );
  const next = reconcilePage(
    fast,
    initial,
    { jobs: [], next: 100 },
    now + 60000,
  );
  const failed = reconcilePage(fast, next, new FeedLimit("7200"), now + 120000);
  assert.equal(failed.offset, 100);
  assert.equal(failed.feed.next, "2026-06-10T14:02:00.000Z");
  assert.equal(failed.feed.jobs[0].verified, initial.feed.checked);
  const partial = reconcilePage(fast, failed, { jobs: [], partial: true });
  assert.equal(visibleJobs([partial.feed, initial.feed]).length, 1);
  const recovered = reconcilePage(fast, partial, { jobs: [job] });
  assert.equal(recovered.feed.jobs[0].firstSeen, initial.feed.checked);
  const missing = reconcilePage(fast, recovered, { jobs: [] });
  assert.equal(missing.feed.jobs[0].unconfirmed, true);
  assert.equal(visibleJobs([missing.feed]).length, 0);
  assert.equal(reconcilePage(fast, missing, { jobs: [] }).feed.jobs.length, 0);
});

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

test("the board filters all levels and distinguishes posting date, first discovery and verification", () => {
  const stamp = "2026-06-10T12:00:00.000Z";
  const now = Date.parse(stamp);
  const [job] = parseOpenings(employers[0], {
    jobs: [
      {
        ...role,
        title: "Senior Data Engineer",
        location: { name: "Mohali" },
        first_published: stamp,
      },
    ],
  }).jobs;
  const state = agentState.parse({
    rules: {
      enabled: true,
      level: "Senior",
      family: "Data & AI",
      posted: "1 hour",
    },
  });
  assert.equal(rankedJobs([job], state.rules, [], now).length, 1);
  assert.equal(rankedJobs([job], state.rules, [], now + 3600001).length, 0);
  assert.equal(
    rankedJobs([{ ...job, posted: "", firstSeen: stamp }], state.rules, [], now)
      .length,
    0,
  );
  const feed = { slug: "stripe", checked: stamp, jobs: [job] };
  assert.deepEqual(planReview(state, [feed], [], [], now).queue, [job.key]);
  assert.deepEqual(
    planReview(state, [{ ...feed, status: "unavailable" }], [], [], now).queue,
    [],
  );
  assert.deepEqual(
    planReview(
      state,
      [{ ...feed, jobs: [{ ...job, verified: "2026-06-10T11:00:00.000Z" }] }],
      [],
      [],
      now,
    ).queue,
    [],
  );
});

test("the public client consumes a paged snapshot then a delta without trusting injected jobs", async (context) => {
  const feed = parseOpenings(employers[0], { jobs: [role] });
  const epoch = "00000000-0000-4000-8000-000000000000:";
  const pages = [
    { reset: true, feeds: [feed], more: true, cursor: epoch + 1 },
    {
      reset: false,
      feeds: [{ ...feed, slug: "okta" }],
      more: false,
      cursor: epoch + 2,
    },
    {
      reset: false,
      feeds: [{ ...feed, jobs: [] }],
      more: false,
      cursor: epoch + 3,
    },
  ];
  context.mock.method(
    globalThis,
    "fetch",
    async (path: string, init: RequestInit) => {
      assert.equal(init.credentials, "omit");
      assert.equal(init.redirect, "error");
      assert.equal(
        new URL(path).searchParams.get("after"),
        pages.length === 3 ? null : epoch + (3 - pages.length),
      );
      return pages.length
        ? Response.json(pages.shift())
        : new Response(null, { status: 204 });
    },
  );
  const base = "https://index.example.org";
  const signal = AbortSignal.timeout(1000);
  const first = await pullIndex(base, [], "", signal);
  assert.deepEqual(
    first.feeds.map((item) => item.jobs.length),
    [1, 0],
  );
  const next = await pullIndex(base, first.feeds, first.cursor, signal);
  assert.deepEqual(
    next.feeds.map((item) => item.jobs.length),
    [0, 0],
  );
  assert.equal(
    (await pullIndex(base, next.feeds, next.cursor, signal)).feeds,
    next.feeds,
  );
  assert.equal(
    trustedFeeds([
      {
        ...feed,
        jobs: [{ ...feed.jobs[0], captured: { description: "private" } }],
      },
    ]).length,
    0,
  );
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
