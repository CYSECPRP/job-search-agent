import assert from "node:assert/strict";
import { once } from "node:events";
import { createHmac } from "node:crypto";
import { publicFeedServer } from "../src/server/public-feed.ts";
import { indexedOpening } from "../src/server/public-index.ts";
import { parsePosting } from "../src/server/discovery.ts";
import { readIndexPage } from "../src/server/public-index.ts";
import test from "node:test";
import { openIndex } from "../src/server/index-store.ts";
import {
  initialState,
  reconcilePage,
  resumeSnapshot,
} from "../src/server/index-state.ts";
import { trustedFeeds } from "../src/domain/public-jobs.ts";
import { freshJobs } from "../src/domain/job-agent.ts";
import { careerLinks, careerPosting } from "../src/server/career-sitemap.ts";
import { techFamily } from "../src/domain/eligibility.ts";
import { createScheduler } from "../src/worker/public-index.ts";
import { sourceFor } from "../src/domain/public-sources.ts";
import { feedKey } from "../src/server/public-index.ts";

const board = sourceFor("SmartRecruiters:Freshworks")!;
const key = feedKey(board);

test("a multi-site employer can hire in a secondary India location without duplicate listings", async (context) => {
  const source = sourceFor("Workable:tiger-analytics")!;
  const role = {
    shortcode: "ABC123",
    title: "Data Engineer",
    country: "Canada",
    city: "Toronto",
    locations: [{ city: "Kochi", country: "India" }],
    description: "Build and maintain data pipelines using SQL and Python.",
  };
  context.mock.method(globalThis, "fetch", async () =>
    Response.json({
      jobs: [role, { ...role, city: "Mumbai", country: "India" }],
    }),
  );
  const page = await readIndexPage(source);
  assert.equal(page.jobs.length, 1);
  assert.match(page.jobs[0].location, /Kochi/);
  assert.match(page.jobs[0].location, /Mumbai/);
  assert.equal(page.jobs[0].india, true);
});

test("a fresh static build resumes a partial inventory without making old pages fresh", () => {
  const now = Date.now();
  const job = indexedOpening(
    board,
    parsePosting(board, {
      id: "683",
      title: "Platform Engineer",
      location: "Pune",
      descriptionPlain:
        "Build and maintain cloud infrastructure for our clients.",
      jobUrl: "https://jobs.smartrecruiters.com/Freshworks/683",
    })!,
  )!;
  const first = reconcilePage(
    board,
    initialState(board),
    { jobs: [job], next: 100 },
    now,
  );
  const [wire] = trustedFeeds(JSON.parse(JSON.stringify([first.feed])));
  const restored = resumeSnapshot(wire);
  assert.equal(restored.offset, 100);
  const last = reconcilePage(board, restored, { jobs: [] }, now + 21600000);
  assert.equal(last.feed.status, "checked");
  assert.equal(last.feed.jobs[0].unconfirmed, false);
  assert.deepEqual(freshJobs([last.feed], now + 21600000), []);
});

test("direct careers require a scoped URL and an actual open role, not a sitemap hint", () => {
  const source = sourceFor("Portal:wipro")!;
  const url =
    "https://careers.wipro.com/job/Chennai-Developer-IND-600119/124-en_US/";
  const xml = `<urlset><url><loc>${url}</loc></url><url><loc>https://example.org/job/Fake-IND-1/174/</loc></url></urlset>`;
  assert.deepEqual(careerLinks(source, xml), [[url, ""]]);
  const html = `<span itemprop="title">Developer</span><span class="joblayouttoken-label">City:</span><span class="rtltextaligneligible">Chennai</span><div itemprop="description">Build software and test Python APIs for our team.</div>`;
  const apply = `<button class="unify-apply-now">Apply now</button>`;
  assert.equal(careerPosting(source, url, html), undefined);
  assert.equal(careerPosting(source, url, html + apply)?.location, "Chennai");
  assert.equal(
    careerPosting(
      source,
      url,
      html +
        apply +
        `<link rel="canonical" href="https://example.org/jobs/124">`,
    ),
    undefined,
  );
  assert.equal(techFamily("Quality Assurance Hardlines & Homesoft"), undefined);
  assert.equal(
    techFamily("Accounting Analyst", "We build software"),
    undefined,
  );
});

test("public API publishes verified changes without a browser and never accepts arbitrary listing URLs", async () => {
  const store = await openIndex("memory://");
  const scheduler = await createScheduler(store, [board]);
  const posting = parsePosting(board, {
    id: "3846",
    name: "not a key",
    title: "Software Intern",
    country: "IN",
    location: "Bengaluru",
    descriptionPlain: "Build software and maintain data pipelines in Python.",
    jobUrl: "https://jobs.smartrecruiters.com/Freshworks/3846",
  })!;
  const job = indexedOpening(board, posting)!;
  const secret = "synthetic-notification-test-value-only";
  const server = publicFeedServer(scheduler, {
    keys: { [key]: secret },
    detail: async () => ({
      job,
      description: posting.description,
      questions: [],
    }),
  });
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const api = `http://127.0.0.1:${address.port}/v1`;
    const initial = await (await fetch(`${api}/feeds`)).json();
    assert.equal(initial.reset, true);
    await scheduler.tick(Date.now(), async () => ({ jobs: [job] }));
    const response = await fetch(`${api}/feeds?after=${initial.cursor}`, {
      headers: { Origin: "https://cysecprp.github.io" },
    });
    assert.equal(
      response.headers.get("access-control-allow-origin"),
      "https://cysecprp.github.io",
    );
    const delta = await response.json();
    assert.equal(delta.reset, false);
    assert.equal(delta.feeds[0].jobs[0].key, job.key);
    assert.doesNotMatch(
      JSON.stringify(delta),
      /description|questions|pipelines|resume|email/i,
    );
    assert.equal(
      (await fetch(`${api}/feeds?after=${delta.cursor}`)).status,
      204,
    );
    assert.equal((await fetch(`${api}/jobs/${job.key}`)).status, 200);
    assert.equal(
      (await fetch(`${api}/jobs/index-999?url=https://example.org`)).status,
      404,
    );
    assert.equal(
      (
        await fetch(`${api}/feeds`, {
          headers: { Origin: "https://example.org" },
        })
      ).status,
      403,
    );
    assert.equal(
      (await fetch(`${api}/notify`, { method: "POST" })).status,
      403,
    );
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", secret)
      .update(`${timestamp}\n${key}\nchange-147`)
      .digest("hex");
    const sent = await fetch(`${api}/notify`, {
      method: "POST",
      headers: {
        "x-rolelane-time": timestamp,
        "x-rolelane-source": key,
        "x-rolelane-event": "change-147",
        "x-rolelane-signature": signature,
      },
    });
    assert.equal(sent.status, 202);
    scheduler.restrict([key]);
    assert.equal((await fetch(`${api}/jobs/${job.key}`)).status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await store.close();
  }
});

test("a public-only worker recovers leases, resumes pages after restart and obeys retry timing", async () => {
  const store = await openIndex("memory://");
  try {
    const now = Date.now();
    const first = await store.claim(key, now);
    assert.ok(first);
    assert.equal(await store.claim(key, now), undefined);
    const scheduler = await createScheduler(store, [board]);
    await scheduler.tick(now + 91000, async () => ({ jobs: [], next: 100 }));
    const snapshot = scheduler.states.get(key)!;
    assert.equal(snapshot.offset, 100);
    assert.equal(await first.publish(snapshot), false);
    const restored = await createScheduler(store, [board]);
    assert.equal(restored.states.get(key)?.offset, 100);
    const offsets: number[] = [];
    const scan = async (_board: typeof board, offset = 0) => {
      offsets.push(offset);
      return { jobs: [] };
    };
    await restored.tick(now, scan);
    assert.deepEqual(offsets, []);
    await restored.tick(Date.parse(snapshot.feed.next!), scan);
    assert.deepEqual(offsets, [100]);
    assert.equal(restored.states.get(key)?.feed.status, "checked");
    assert.equal(await restored.notify(key, "change1"), true);
    assert.equal(await restored.notify(key, "change1"), false);
    restored.restrict([key]);
    await restored.tick(now + 7200000, scan);
    assert.deepEqual(offsets, [100]);
  } finally {
    await store.close();
  }
});
