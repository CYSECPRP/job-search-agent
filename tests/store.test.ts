import test from "node:test";
import assert from "node:assert/strict";
import { emptyWorkspace } from "../src/domain/workspace.ts";
import { asOwner, claimScheduled, load, remove, reserve, save, used } from "../src/server/store.ts";

test("owner policies isolate data even without a WHERE clause; stale revisions fail", async () => {
  const { payload } = await load("first", emptyWorkspace);
  await load("second", emptyWorkspace);
  const rows = await asOwner("first", (query) => query("select owner from job_agent.workspaces"));
  assert.deepEqual(rows, [{ owner: "first" }]);
  assert.deepEqual(
    await asOwner("second", (query) =>
      query("delete from job_agent.workspaces where owner='first' returning owner"),
    ),
    [],
  );
  await assert.rejects(
    asOwner("first", (query) =>
      query("insert into job_agent.workspaces(owner,payload) values('other','{}')"),
    ),
  );
  payload.profile.name = "Sample person";
  const writes = await Promise.allSettled([save("first", 0, payload), save("first", 0, payload)]);
  assert.equal(writes.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal((await load("second")).payload.profile.name, "");
  await remove("first", 1);
  await assert.rejects(load("first"), /not found/);
});

test("only one worker claims a due search and cancellation removes it from the queue", async () => {
  await load("timer", emptyWorkspace);
  await asOwner("timer", (query) => query("update job_agent.workspaces set next_scan=now()"));
  assert.equal(await claimScheduled(), "timer");
  assert.equal(await claimScheduled(), undefined);
  await save("timer", 0, emptyWorkspace(), true);
  assert.equal(await claimScheduled(), undefined);
});

test("quota claims are atomic across accounts and reject over-budget operations", async () => {
  const racing = await Promise.allSettled([reserve("first", "AI", 2, 3, 4), reserve("first", "AI", 2, 3, 4)]);
  assert.equal(racing.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(await used("first", "AI"), 2);
  await reserve("second", "AI", 2, 3, 4);
  await assert.rejects(reserve("third", "AI", 1, 3, 4), /limit reached/);
  assert.equal(await used("third", "AI"), 0);
});
