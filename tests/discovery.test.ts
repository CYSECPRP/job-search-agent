import test from "node:test";
import assert from "node:assert/strict";
import {
  parsePosting,
  resolveLink,
  scan,
  scanMap,
  importLeads,
  fetchPosting,
  duplicate,
  registry,
} from "../src/server/discovery.ts";
import { emptyWorkspace, type Board } from "../src/domain/workspace.ts";
import { parseFeed, portalSchema } from "../src/server/portals.ts";
import { detectBoard, readVendor } from "../src/server/boards.ts";
import {
  directoryRows,
  reviewedBoards,
} from "../src/server/employer-directory.ts";

const greenhouse: Board = { provider: "Greenhouse", slug: "example" };

test("directory candidates require canonical public boards and respect retirements", () => {
  const data = {
    name: "Example",
    ats: "lever",
    careers_url: "https://jobs.lever.co/example",
    contribution: "example-2026",
  };
  const rows = directoryRows(
    [
      data,
      { ...data, retired: true },
      data,
      { ...data, careers_url: "https://jobs.lever.co.example.org/other" },
      { ...data, careers_url: "https://jobs.lever.co/other/post" },
      {
        ...data,
        careers_url: "https://jobs.lever.co/india",
        countries: ["IN"],
      },
    ]
      .map((row) => JSON.stringify(row))
      .join("\n"),
    "lever",
  );
  assert.deepEqual(
    rows.map(({ key, retired, india }) => [key, retired, india]),
    [
      ["Lever:example", true, false],
      ["Lever:india", false, true],
    ],
  );
});

test("only reviewed, active employer identities can join the shared schedule", () => {
  const key = "Lever:example";
  const row = {
    key,
    name: "Example",
    retired: false,
    url: "https://jobs.lever.co/example",
    attribution: "synthetic",
    india: false,
  };
  const directory = {
    commit: "test",
    checked: "",
    shards: { sample: { sha: "test", rows: [row] } },
  };
  const approval = { key, name: row.name, minutes: 35 };
  assert.deepEqual(reviewedBoards(directory, [approval]), [
    { provider: "Lever", slug: "example", name: row.name, minutes: 35 },
  ]);
  assert.deepEqual(
    reviewedBoards(directory, [{ ...approval, name: "Another" }]),
    [],
  );
  row.retired = true;
  assert.deepEqual(reviewedBoards(directory, [approval]), []);
});

test("declarative feeds retain scoped URLs and distinguish short cards from real descriptions", () => {
  const recipe = {
    slug: "example",
    company: "Example",
    url: "https://example.org/feed",
  };
  const rss = portalSchema.parse({ ...recipe, format: "RSS/Atom" });
  const feed = parseFeed(
    rss,
    "<rss><channel><item><title>Data Intern</title><link>https://example.org/jobs/1</link><description><![CDATA[<p>Build Python tools for internal reporting.</p>]]></description><location>Pune</location></item><item><title>Hidden</title><link>https://elsewhere.example.org/2</link></item></channel></rss>",
  );
  assert.equal(feed.length, 1);
  assert.equal(feed[0].incomplete, false);
  const atom = parseFeed(
    rss,
    "<feed><entry><title>Data Intern</title><link href='/jobs/3'/></entry></feed>",
  );
  assert.equal(atom[0].incomplete, true);
  const custom = portalSchema.parse({
    ...recipe,
    format: "JSON",
    fields: { title: "opening", url: "posting" },
  });
  assert.equal(
    parseFeed(custom, '[{"opening":"Analyst","posting":"/jobs/4"}]')[0].title,
    "Analyst",
  );
  assert.equal(
    portalSchema.safeParse({ ...recipe, script: "run" }).success,
    false,
  );
});

test("large source lists rotate without dropping later boards", async () => {
  const workspace = emptyWorkspace();
  workspace.preferences.boards = Array.from({ length: 8 }, (_, index) => ({
    ...greenhouse,
    slug: `board${index}`,
  }));
  const visited: string[] = [];
  const read = async (board: Board) => {
    visited.push(board.slug);
    return [];
  };
  await scan(workspace, read);
  await scan(workspace, read);
  assert.equal(new Set(visited).size, 8);
  assert.equal(workspace.nextBoard, 0);
});

test("vendor feeds resolve a restricted detail endpoint and paging offset", async (context) => {
  const board: Board = { provider: "Workday", slug: "example.wd3.Careers" };
  context.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      const { pathname, hostname } = new URL(url);
      if (hostname === "example.wd3.myworkdayjobs.com") {
        if (pathname.endsWith("/jobs")) {
          const offset = JSON.parse(String(options.body)).offset;
          return Response.json({
            total: 2,
            jobPostings: [
              {
                title: "Data Intern",
                locationsText: "Pune",
                externalPath: `/job/Pune/Data_R${offset}`,
              },
            ],
          });
        }
        return Response.json({
          jobPostingInfo: {
            title: "Data Intern",
            location: "Pune",
            jobDescription: "Work with Python and SQL for product quality.",
          },
        });
      }
      if (hostname === "api.smartrecruiters.com")
        return Response.json({
          id: "123",
          name: "Data Intern",
          location: { country: "IN" },
          jobAd: {
            sections: {
              description: { text: "Build Python tools for daily automation." },
            },
          },
        });
      const item = {
        title: "Data Intern",
        shortcode: "abc",
        slug: "abc",
        country: "India",
        description: "Work on software automation with Python.",
      };
      return Response.json({ jobs: [item], offers: [item] });
    },
  );
  const workspace = emptyWorkspace();
  workspace.preferences.boards = [board];
  await scan(workspace);
  assert.equal(workspace.jobs[0].incomplete, true);
  assert.equal(workspace.feeds?.["Workday:example.wd3.Careers"].offset, 1);
  await scan(workspace);
  assert.equal(workspace.jobs.length, 2);
  for (const link of [
    "https://example.wd3.myworkdayjobs.com/Careers/job/Pune/Data_R0",
    "https://apply.workable.com/demo/j/abc/",
    "https://demo.recruitee.com/o/abc",
    "https://jobs.smartrecruiters.com/demo/123-intern",
  ]) {
    const { board, id } = detectBoard(link)!;
    assert.match(JSON.stringify(await readVendor(board, id)), /Python/);
  }
  await assert.rejects(readVendor(board, "/job/../../other"), /Invalid/);
  assert.equal(
    detectBoard("https://example.wd3.myworkdayjobs.com.example.org/Careers"),
    undefined,
  );
});
const description = "Work with our team to develop and test cloud software.";
const sample = {
  id: 22,
  absolute_url: "https://boards.greenhouse.io/example/jobs/22",
  location: { name: "Bengaluru" },
  title: "Cloud Intern",
  content: `&lt;p&gt;${description}&lt;/p&gt;`,
};

test("board parsing distinguishes work mode and respects direct-link-only listings", () => {
  const ashby: Board = { provider: "Ashby", slug: "org" };
  const row = {
    jobUrl: "https://jobs.ashbyhq.com/org/123",
    title: "Developer",
    descriptionPlain: description,
    workplaceType: "Hybrid",
    isRemote: true,
  };
  assert.equal(parsePosting(ashby, row)?.mode, "Hybrid");
  assert.equal(parsePosting(ashby, { ...row, isListed: false }), undefined);
  assert.equal(parsePosting(greenhouse, sample)?.description, description);
  assert.equal(
    parsePosting(
      { provider: "Lever", slug: "org" },
      {
        id: "post",
        text: "Developer",
        categories: { location: "Delhi", commitment: "Internship" },
        descriptionPlain: description,
        hostedUrl: "https://jobs.lever.co/org/post",
      },
    )?.type,
    "Internship",
  );
});

test("only enabled board URLs resolve, distinct requisitions do not merge", () => {
  assert.equal(resolveLink(sample.absolute_url, [greenhouse])?.id, "22");
  assert.equal(resolveLink(sample.absolute_url, []), undefined);
  assert.equal(
    resolveLink(sample.absolute_url, registry([greenhouse]))?.id,
    "22",
  );
  assert.throws(() => registry([{ ...greenhouse, slug: "../not-a-board" }]));
  assert.equal(
    resolveLink("https://boards.greenhouse.io.example.org/example/jobs/22", [
      greenhouse,
    ]),
    undefined,
  );
  const record = parsePosting(greenhouse, sample)!;
  assert.equal(duplicate(record, { ...record, remoteId: "23" }), false);
  assert.equal(
    duplicate(record, {
      ...record,
      remoteId: undefined,
      url: record.url + "?utm_medium=mail",
    }),
    true,
  );
});

test("scans keep partial results, skip mismatches and resume without duplicating", async () => {
  const workspace = emptyWorkspace();
  workspace.preferences.boards = [
    greenhouse,
    { provider: "Lever", slug: "down" },
  ];
  async function read(board: Board) {
    if (board.slug === "down") throw new Error("offline");
    return [
      {},
      sample,
      sample,
      { ...sample, id: 23, title: "Designer" },
      { ...sample, id: 24, title: "Cloud Engineer" },
      { ...sample, id: 25, location: { name: "Remote - US" } },
      {
        ...sample,
        id: 26,
        absolute_url: sample.absolute_url + "6",
        location: { name: "Remote" },
      },
    ];
  }
  await scan(workspace, read);
  const result = workspace.feeds?.[`${greenhouse.provider}:${greenhouse.slug}`];
  assert.ok(result);
  assert.equal(result.skipped, 1);
  assert.equal(result.duplicates, 1);
  assert.equal(result.added, 2);
  assert.equal(result.deferred, 0);
  const excluded = Object.values(result.exclusions ?? {}).reduce(
    (sum, value) => sum + value,
    0,
  );
  assert.equal(
    result.added + result.skipped + result.duplicates + excluded,
    result.count,
  );
  await scan(workspace, read);
  const failure = workspace.feeds?.["Lever:down"];
  assert.ok(failure?.retry);
  assert.equal(failure.failures, 1);
  assert.match(failure.issue ?? "", /Source unavailable/);
  assert.equal(workspace.jobs.length, 2);
  assert.equal(
    workspace.jobs.filter((job) => job.automation?.state === "queued").length,
    1,
  );
  assert.match(
    workspace.jobs.find((job) => job.remoteId === "26")!.automation!.reason!,
    /unconfirmed/,
  );
  assert.match(workspace.reports.join(" "), /paused/);
});

test("broad tech discovery uses full-time JD signals, secondary locations, ties and updates", async () => {
  const workspace = emptyWorkspace();
  workspace.preferences.boards = [greenhouse];
  const rows = [
    "Platform associate",
    "SOC analyst",
    "Senior developer",
    "Campus recruiter",
  ].map((title, index) => ({
    ...sample,
    id: index,
    absolute_url: sample.absolute_url + index,
    title,
    employmentType: "FullTime",
    location: "London",
    secondaryLocations: [
      { address: { postalAddress: { addressCountry: "IN" } } },
    ],
    content:
      "Build software and Python data tools. 0-2 years of experience. New grads welcome.",
  }));
  await scan(workspace, async () => rows);
  assert.deepEqual(
    workspace.jobs.map((job) => job.title),
    ["SOC analyst", "Platform associate"],
  );
  assert.equal(workspace.jobs[0].type, "Full-time");
  assert.equal(workspace.jobs[0].automation?.state, "queued");
  assert.deepEqual(workspace.feeds?.["Greenhouse:example"].exclusions, {
    "Not early-career technology": 2,
  });
  rows[1].content += " More Python.";
  await scan(workspace, async () => rows);
  assert.equal(workspace.jobs[0].priorDescriptions.length, 1);
  assert.equal(workspace.jobs.length, 2);
});

test("a permitted portal reads only the configured structured feed, never JD links or unregistered pages", async (context) => {
  const original = process.env.JOB_AGENT_PORTALS;
  context.after(() => {
    if (original === undefined) delete process.env.JOB_AGENT_PORTALS;
    else process.env.JOB_AGENT_PORTALS = original;
  });
  const url = "https://careers.example.org/roles";
  process.env.JOB_AGENT_PORTALS = JSON.stringify([
    { slug: "example", company: "Example Labs", url },
  ]);
  const listing = {
    "@type": "JobPosting",
    title: "Product Intern",
    description:
      "<p>Build software and test product changes with our team.</p>",
    url: "/roles/123",
    jobLocationType: "TELECOMMUTE",
    applicantLocationRequirements: { "@type": "Country", name: "India" },
    datePosted: "2026-05-21",
    employmentType: "INTERN",
  };
  const graph = {
    "@graph": [
      listing,
      { ...listing, url: "https://elsewhere.example.org/jobs" },
      {
        ...listing,
        url: "/roles/us",
        applicantLocationRequirements: { name: "United States" },
      },
    ],
  };
  const requests: string[] = [];
  context.mock.method(globalThis, "fetch", async (input: string) => {
    requests.push(input);
    return new Response(
      `<script>not job data</script><script type="application/ld+json">${JSON.stringify(graph)}</script>`,
    );
  });
  const workspace = emptyWorkspace();
  workspace.preferences.boards = registry().filter(
    (board) => board.provider === "Portal",
  );
  await scan(workspace);
  assert.equal(workspace.jobs.length, 1);
  const job = workspace.jobs[0];
  assert.equal(job.company, "Example Labs");
  assert.equal(job.mode, "Remote");
  assert.equal(job.automation?.state, "queued");
  assert.deepEqual(workspace.feeds?.["Portal:example"].exclusions, {
    "Outside target locations": 1,
  });
  const ref = resolveLink(job.url)!;
  assert.equal((await fetchPosting(ref.board, ref.id)).title, "Product Intern");
  await assert.rejects(
    fetchPosting({ provider: "Portal", slug: "another" }, "123"),
    /not enabled/,
  );
  assert.deepEqual(requests, [url, url]);
});

test("shared Map is opt-in, transmits filters only, saves a cursor and holds short cards for review", async (context) => {
  const workspace = emptyWorkspace();
  workspace.profile.cv = "Private candidate information";
  const calls: RequestInit[] = [];
  context.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      assert.equal(url, "https://mcp.career-ops.org/mcp");
      calls.push(options);
      if (calls.length > 1) return new Response(null, { status: 503 });
      const card = {
        title: "Data Intern",
        url: "https://example.org/job",
        employer: { name: "Example" },
        locations: ["Pune"],
        countries: ["IN"],
        employment_type: "internship",
      };
      return Response.json({
        result: {
          structuredContent: {
            results: [
              card,
              card,
              { ...card, listed: false },
              { ...card, url: "javascript:void(0)" },
            ],
            next_cursor: "second",
          },
        },
      });
    },
  );
  await assert.rejects(scan(workspace), /Select/);
  assert.equal(calls.length, 0);
  workspace.preferences.catalog = {
    query: "intern",
    country: "IN",
    consent: true,
  };
  await scan(workspace);
  await scan(workspace);
  assert.equal(calls.length, 1);
  assert.doesNotMatch(String(calls[0].body), /Private|candidate information/);
  assert.equal(workspace.jobs.length, 1);
  assert.equal(workspace.jobs[0].automation?.state, "review");
  assert.equal(workspace.jobs[0].incomplete, true);
  assert.equal(workspace.mapPage?.cursor, "second");
  assert.equal(workspace.feeds?.Map.count, 4);
  assert.equal(workspace.feeds?.Map.skipped, 2);
  assert.equal(workspace.feeds?.Map.duplicates, 1);
  workspace.mapPage.checked = new Date(Date.now() + 100).toISOString();
  await assert.rejects(scanMap(workspace, true), /space out/);
  assert.equal(workspace.feeds?.Map.failures, 0);
  workspace.mapPage.checked = new Date(Date.now() - 5000).toISOString();
  assert.match(await scanMap(workspace, true), /unavailable/);
  assert.ok(workspace.feeds?.Map.retry);
  await assert.rejects(scanMap(workspace, true), /paused/);
  workspace.mapPage.next = workspace.mapPage.checked;
  await scan(workspace);
  assert.equal(calls.length, 2);
});

test("a Map lead upgrades in place and a missed full-feed listing needs a new source check", async () => {
  const workspace = emptyWorkspace();
  workspace.preferences.boards = [greenhouse];
  const posting = parsePosting(greenhouse, sample)!;
  const lead = {
    ...posting,
    source: "Career-Ops Map" as const,
    board: undefined,
    remoteId: undefined,
    incomplete: true,
    description: "",
    title: "Old wording",
    id: "stable",
  };
  importLeads(workspace, [lead]);
  assert.equal(workspace.jobs[0].automation?.state, "queued");
  await scan(workspace, async () => [sample]);
  const job = workspace.jobs[0];
  assert.equal(workspace.jobs.length, 1);
  assert.equal(job.id, "stable");
  assert.equal(job.source, "Greenhouse");
  assert.equal(job.description, description);
  await scan(workspace, async () => [
    { ...sample, id: 88, absolute_url: sample.absolute_url + "8" },
  ]);
  assert.ok(job.missingSince);
  assert.equal(job.automation?.state, "review");
  await scan(workspace, async () => [sample]);
  assert.equal(job.missingSince, undefined);
});
