import test from "node:test";
import assert from "node:assert/strict";
import {
  parsePosting,
  resolveLink,
  scan,
  duplicate,
  registry,
} from "../src/server/discovery.ts";
import { emptyWorkspace, type Board } from "../src/domain/workspace.ts";

const greenhouse: Board = { provider: "Greenhouse", slug: "example" };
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
      sample,
      { ...sample, id: 23, title: "Designer" },
      { ...sample, id: 24, title: "Cloud Engineer" },
      { ...sample, id: 25, location: { name: "Remote - US" } },
      { ...sample, id: 26, location: { name: "Remote" } },
    ];
  }
  await scan(workspace, read);
  await scan(workspace, read);
  assert.equal(workspace.jobs.length, 1);
  assert.match(workspace.reports.join(" "), /incomplete/);
});
