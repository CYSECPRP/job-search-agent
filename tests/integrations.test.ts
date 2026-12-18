import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  notionRows,
  openGrant,
  sealGrant,
  syncRows,
} from "../src/server/notion.ts";
import { sampleWorkspace } from "../src/domain/sample.ts";
import { inboxHeaders } from "../src/domain/reply.ts";

test("Notion exports cannot include candidate facts, notes, email, or sample roles", () => {
  const workspace = sampleWorkspace();
  assert.deepEqual(notionRows(workspace), []);
  workspace.jobs[0].source = "Manual";
  const job = workspace.jobs[0];
  assert.deepEqual(notionRows(workspace), [
    `${job.company} | ${job.title} | ${job.stage} | ${job.deadline}`,
  ]);
});

test("database sync updates the same selected job, refuses duplicate keys and omits private content", async () => {
  const workspace = sampleWorkspace();
  const job = workspace.jobs[0];
  job.source = "Manual";
  const rows = new Map<string, string>();
  const writer = {
    find: async (key: string) => (rows.has(key) ? [key] : []),
    write: async (row: { identity: string }) => {
      rows.set(row.identity, JSON.stringify(row));
    },
  };
  const ids = [job.id];
  assert.match(await syncRows(workspace, "owner", ids, writer), /1 created/);
  job.stage = "Interview";
  assert.match(await syncRows(workspace, "owner", ids, writer), /1 updated/);
  assert.equal(rows.size, 1);
  assert.match([...rows.values()][0], /Interview/);
  assert.doesNotMatch(
    [...rows.values()][0],
    /owner|description|email|profile|notes/,
  );
  await assert.rejects(
    syncRows(workspace, "owner", ids, {
      ...writer,
      find: async () => ["one", "two"],
    }),
    /Duplicate/,
  );
  await assert.rejects(
    syncRows(workspace, "owner", [workspace.jobs[1].id], writer),
    /Select/,
  );
});

test("temporary Notion approval is bound to one workspace owner and purpose", async () => {
  const secret = randomUUID();
  const cookie = await sealGrant(
    "one",
    "publish",
    "example-value",
    "Demo",
    secret,
  );
  assert.equal(
    (await openGrant(cookie, "publish", secret, "one")).name,
    "Demo",
  );
  await assert.rejects(openGrant(cookie, "publish", secret, "two"));
  await assert.rejects(openGrant(cookie, "state", secret));
});

test("reply review requests headers only, ignores unrelated senders and never updates automatically", async () => {
  const job = sampleWorkspace().jobs.find((item) => item.stage === "Applied")!;
  const email = "user@example.org";
  const seen: string[] = [];
  const fixture: typeof fetch = async (input) => {
    const url = new URL(String(input));
    seen.push(url.pathname);
    if (url.pathname.endsWith("profile"))
      return Response.json({ emailAddress: email });
    if (url.pathname.endsWith("messages")) {
      assert.equal(url.searchParams.has("q"), false);
      return Response.json({ messages: [{ id: "a" }, { id: "b" }] });
    }
    assert.equal(url.searchParams.get("format"), "metadata");
    assert.deepEqual(url.searchParams.getAll("metadataHeaders"), [
      "Subject",
      "From",
      "Date",
    ]);
    return Response.json({
      payload: {
        headers: [
          { name: "Subject", value: "Invite you to interview" },
          {
            name: "From",
            value: url.pathname.endsWith("/a") ? job.company : "Other",
          },
          { name: "Date", value: new Date().toUTCString() },
        ],
      },
    });
  };
  const hints = await inboxHeaders(job, email, "offline", fixture);
  assert.equal(hints.length, 1);
  assert.equal(hints[0].stage, "Interview");
  assert.equal(job.stage, "Applied");
  await assert.rejects(
    inboxHeaders(job, "another@example.org", "offline", fixture),
  );
  assert.equal(seen.length, 5);
});
