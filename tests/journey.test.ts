import assert from "node:assert/strict";
import test from "node:test";
import { execute, start } from "../src/server/actions.ts";
import { actions } from "../src/domain/commands.ts";
import { iso } from "../src/domain/workspace.ts";

test("import to draft to actual submission preserves the original kit across later changes", async () => {
  const account = {
    owner: "applicant",
    email: "person@example.org",
    local: false,
  };
  const other = { owner: "other", email: "other@example.org", local: false };
  let state = await start(account);
  await start(other);
  const call = async (body: unknown) => {
    const result = await execute(account, state.revision, actions.parse(body));
    assert.ok(!(result instanceof Response) && result.snapshot);
    state = result.snapshot;
  };
  await call({
    action: "profile",
    profile: {
      ...state.workspace.profile,
      name: "Example Person",
      cv: "Built Python tooling for data workflows at Sample Studio.",
    },
    confirm: true,
  });
  await call({
    action: "capture",
    listing: {
      title: "Software Engineer",
      company: "Sample",
      location: "Delhi",
      salary: "",
      mode: "Hybrid",
      type: "Graduate",
      deadline: "",
      url: "",
      description: "Develop tools for automated reporting in Python.",
    },
  });
  const id = state.workspace.jobs[0].id;
  await call({ action: "draft", id, ai: false });
  const version = state.workspace.jobs[0].kits[0].id;
  assert.equal(state.workspace.jobs[0].stage, "Drafted");
  await call({ action: "ready", id, version, confirm: true });
  const file = {
    action: "file" as const,
    version,
    id,
    format: "pdf" as const,
    kind: "CV" as const,
  };
  await assert.rejects(execute(other, 0, file), /not found/);
  const download = await execute(account, state.revision, file);
  assert.ok(
    download instanceof Response &&
      download.headers.get("Content-Type") === "application/pdf",
  );
  const track = {
    action: "track",
    stage: "Applied",
    id,
    date: iso().slice(0, 10),
    note: "",
    confirm: false,
  };
  await assert.rejects(call(track), /Confirm/);
  await call({ ...track, confirm: true });
  await call({
    action: "revise",
    id,
    description: "Develop reporting tools in Python and Java for this team.",
  });
  await call({ action: "draft", id, ai: false });
  assert.equal(state.workspace.jobs[0].stage, "Applied");
  assert.equal(state.workspace.jobs[0].submittedKit, version);
  assert.ok(state.workspace.jobs[0].priorDescriptions.length);
  await call({ action: "reset", scope: "all", confirm: "RESET" });
  assert.equal(state.workspace.jobs.length, 0);
  assert.equal(state.workspace.profile.cv, "");
  assert.ok(state.revision > 0);
  await assert.rejects(
    execute(account, 0, { action: "scan" }),
    /Workspace changed/,
  );
});
