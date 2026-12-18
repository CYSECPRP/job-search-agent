import test from "node:test";
import assert from "node:assert/strict";
import { emptyWorkspace } from "../src/domain/workspace.ts";
import { load } from "../src/server/store.ts";
import {
  configureTelegram,
  correctWebhook,
  pairTelegram,
  parseAlert,
  receiveTelegram,
  telegramStatus,
} from "../src/server/telegram.ts";

const text = `Sample is hiring Software Intern
Location: Remote India
JD: Work on Python tools and testing with the cloud engineering team.
Posting: https://example.org/jobs/123
Apply: https://example.org/apply/123
Form: https://forms.gle/example`;

test("extracts distinct destinations without downloading any forwarded URL", () => {
  const posting = parseAlert(text)!;
  assert.equal(posting.company, "Sample");
  const labeled = parseAlert(
    text.replace(
      "Sample is hiring Software Intern",
      "**Company Name**: Example Labs\nJob Role: Software Intern",
    ),
  );
  assert.equal(labeled?.company, "Example Labs");
  assert.equal(labeled?.title, "Software Intern");
  assert.equal(posting.applyUrl, "https://example.org/apply/123");
  assert.equal(posting.formUrl, "https://forms.gle/example");
  assert.equal(posting.url, "https://example.org/jobs/123");
  assert.equal(posting.type, "Internship");
  assert.equal(parseAlert("Good morning everyone"), undefined);
  assert.equal(
    parseAlert(text.split("Posting:")[0], [
      "https://docs.google.com/forms/d/e/public/viewform",
    ])?.formUrl,
    "https://docs.google.com/forms/d/e/public/viewform",
  );
});

test("one-use pairing, authorized groups, duplicate delivery and revocation are scoped to one owner", async (context) => {
  const original = { ...process.env };
  context.after(() => {
    process.env = original;
  });
  Object.assign(process.env, {
    JOB_AGENT_TELEGRAM_BOT: "SampleBot",
    JOB_AGENT_TELEGRAM_TOKEN: "111:test",
    JOB_AGENT_TELEGRAM_SECRET: "x".repeat(32),
  });
  assert.equal(correctWebhook("wrong"), false);
  assert.equal(correctWebhook("x".repeat(32)), true);
  let status = "member";
  context.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(new URL(url).host, "api.telegram.org");
    return Response.json({ ok: true, result: { status } });
  });
  await load("first", emptyWorkspace);
  await load("other", emptyWorkspace);
  const token = new URL(await pairTelegram("first")).searchParams.get("start");
  const send = (chat: number, body: string, id = 1) =>
    receiveTelegram({
      update_id: id,
      message: {
        chat: { type: chat < 0 ? "group" : "private", id: chat },
        from: { id: chat },
        date: Math.floor(Date.now() / 1000),
        text: body,
      },
    });
  await send(-33333, `/start ${token}`);
  assert.equal((await telegramStatus("first")).connected, false);
  await send(33, `/start ${token}`);
  await send(44, `/start ${token}`);
  await send(44, text);
  assert.equal((await load("first")).payload.jobs.length, 0);
  await assert.rejects(
    configureTelegram("first", ["-33333"], true),
    /administered/,
  );
  status = "administrator";
  await configureTelegram("first", ["-33333"], true);
  await send(-33333, text, 2);
  await send(-33333, text, 2);
  await send(33, text, 3);
  status = "member";
  await send(
    -33333,
    text.replaceAll("123", "999").replace("gle/example", "gle/other"),
    4,
  );
  assert.equal((await load("first")).payload.jobs.length, 1);
  assert.equal((await load("other")).payload.jobs.length, 0);
  await send(33, "/stop", 5);
  assert.equal((await telegramStatus("first")).connected, false);
});
