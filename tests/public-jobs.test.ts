import test from "node:test";
import assert from "node:assert/strict";
import {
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
