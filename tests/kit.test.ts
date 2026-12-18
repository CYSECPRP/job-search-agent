import assert from "node:assert/strict";
import test from "node:test";
import { buildKit, unsupported } from "../src/server/kit.ts";
import {
  answerHistory,
  changeStage,
  checkQuestions,
  countAnswer,
  questionFields,
} from "../src/domain/application.ts";
import { emptyWorkspace, newJob } from "../src/domain/workspace.ts";
import { independentReview } from "../src/server/model.ts";
import { baseTemplate, templateSchema } from "../src/domain/workspace.ts";

const job = newJob({
  company: "Example",
  title: "Software Engineer",
  description: "Python, AWS and Kubernetes for the developer team.",
  mode: "Hybrid",
  type: "Graduate",
  url: "",
  salary: "",
  location: "Pune",
  deadline: "",
  added: "",
  published: "",
  source: "Manual",
  id: "job",
  questions: [
    {
      prompt: "Visa sponsorship?",
      limit: 50,
      unit: "characters",
      required: true,
      answer: "",
    },
  ],
});
const workspace = emptyWorkspace();
workspace.profile = {
  ...workspace.profile,
  confirmed: true,
  name: "Fictional Candidate",
  email: "demo@example.org",
  cv: "EDUCATION\nBS, Example College, 2023-2027\n\nPROJECTS\nBuilt an AWS application using Python and saved 8 hours.",
};

test("a role-specific pack uses confirmed evidence and leaves sensitive questions unanswered", async () => {
  const kit = await buildKit(workspace, job);
  assert.match(kit.docs.Resume, /Software Engineer at Example/);
  assert.ok(
    kit.docs.Resume.indexOf("PROJECTS") < kit.docs.Resume.indexOf("EDUCATION"),
  );
  assert.doesNotMatch(kit.docs.CV, /Kubernetes/);
  assert.deepEqual(kit.audit.Resume.missing, ["Kubernetes"]);
  assert.equal(kit.docs.questions[0].answer, "");
  assert.deepEqual(
    unsupported("Saved 56 hours using Kubernetes", workspace.profile, job),
    ["Kubernetes", "56"],
  );
  await assert.rejects(buildKit(emptyWorkspace(), job), /Confirm/);
  await assert.rejects(
    buildKit(workspace, { ...job, description: "No AI allowed" }),
    /manually/,
  );
});

test("negative and aspirational lines do not qualify as skill evidence or appear in generated documents", async () => {
  const candidate = structuredClone(workspace);
  candidate.profile.cv +=
    "\nNo experience with Kubernetes.\nCurrently learning Terraform.";
  const kit = await buildKit(candidate, job);
  assert.doesNotMatch(kit.docs.Resume, /Kubernetes|Terraform/);
  assert.equal(
    kit.evidence.some((line) => line.includes("Kubernetes")),
    false,
  );
  assert.deepEqual(unsupported("Deployed Kubernetes", candidate.profile, job), [
    "Kubernetes",
  ]);
  assert.ok(candidate.profile.cv.includes("Currently learning"));
});

test("required prompts and limits are preserved; a personal attestation is never guessed", async () => {
  const questions = questionFields([
    "Email *",
    "Why this team? Maximum 15 words *",
    "Do you need visa sponsorship? *",
  ]);
  const { docs } = await buildKit(workspace, { ...job, questions });
  assert.equal(docs.questions[0].answer, workspace.profile.email);
  assert.equal(docs.questions[1].limit, 15);
  assert.equal(docs.questions[1].unit, "words");
  assert.equal(
    countAnswer({ ...docs.questions[1], answer: "one two three" }),
    3,
  );
  assert.equal(docs.questions[2].answer, "");
  assert.throws(
    () => checkQuestions(questions, docs.questions.slice(0, 2)),
    /required/,
  );
  assert.throws(
    () =>
      checkQuestions(
        questions,
        docs.questions.map((item) => ({ ...item, limit: 0 })),
      ),
    /limit/,
  );
});

test("answer reuse requires the submitted version, exact prompt, safe content and current limits", async () => {
  const candidate = structuredClone(workspace);
  const previous = structuredClone(job);
  const [question] = questionFields(["Describe a project *"]);
  previous.questions = [question];
  const saved = await buildKit(candidate, previous);
  const entry = saved.docs.questions[0];
  entry.answer = "Built Python reports.";
  previous.kits = [saved];
  candidate.jobs = [previous];
  const target = { ...job, id: crypto.randomUUID(), company: "Other" };
  const suggest = () => answerHistory(candidate, target, question);
  assert.deepEqual(suggest(), []);
  changeStage(previous, "Applied", "2025-01-01", "", true);
  const unsubmitted = structuredClone(saved);
  unsubmitted.id = crypto.randomUUID();
  unsubmitted.docs.questions[0].answer = "New unsubmitted draft.";
  previous.kits.unshift(unsubmitted);
  assert.deepEqual(
    suggest().map((item) => item.answer),
    ["Built Python reports."],
  );
  assert.equal(question.answer, "");
  assert.deepEqual(
    answerHistory(candidate, target, { ...question, answer: "My draft" }),
    [],
  );
  assert.deepEqual(
    answerHistory(candidate, target, {
      ...question,
      prompt: "Describe a challenge",
    }),
    [],
  );
  assert.deepEqual(
    answerHistory(candidate, target, { ...question, unit: "words", limit: 2 }),
    [],
  );
  for (const text of [
    "Worked at Example.",
    "My salary is private.",
    "Contact me@demo.org",
  ]) {
    entry.answer = text;
    assert.deepEqual(suggest(), []);
  }
  entry.answer = "Built Python reports.";
  entry.prompt = question.prompt = "Describe a project and your visa status";
  assert.deepEqual(suggest(), []);
  entry.prompt = question.prompt = "Describe a project";
  candidate.profileVersion++;
  assert.deepEqual(suggest(), []);
});

test("confirmed project evidence can be used without leaking private interview notes", async () => {
  const current = structuredClone(workspace);
  current.profile.proofs = [
    {
      kind: "Project",
      title: "Deployment lab",
      reference: "https://example.org/confirmed",
      fact: "Built a service with Kubernetes.",
      interview: "private example",
      use: false,
      confirmed: true,
      at: new Date().toISOString(),
    },
  ];
  const first = await buildKit(current, job);
  assert.doesNotMatch(first.docs.Resume, /private example|Kubernetes/);
  current.profile.proofs[0].use = true;
  const second = await buildKit(current, job);
  assert.match(second.docs.Resume, /Deployment lab/);
  assert.ok(second.audit.Resume.covered.includes("Kubernetes"));
  assert.doesNotMatch(JSON.stringify(second), /private example/);
});

test("reusable templates reorder sections, use real evidence and reject commands or invented skills", async () => {
  const candidate = structuredClone(workspace);
  const pack = templateSchema.parse({
    ...baseTemplate,
    priority: "Education",
    cover: "To {{company}},\n\n{{interest}}\n\n{{example}}\n\n{{name}}",
  });
  candidate.templates = [pack];
  candidate.activeTemplate = pack.name;
  const kit = await buildKit(candidate, job);
  assert.ok(
    kit.docs.Resume.indexOf("EDUCATION") < kit.docs.Resume.indexOf("PROJECTS"),
  );
  assert.match(kit.docs["Cover letter"], /To Example,/);
  assert.match(kit.docs["Cover letter"], /AWS/);
  assert.equal(
    templateSchema.safeParse({ ...pack, command: "execute" }).success,
    false,
  );
  pack.cover += " I earned 75 awards in Kubernetes.";
  assert.equal((await buildKit(candidate, job)).template, undefined);
});

test("a title alone is not evidence; edited skills and metrics must be verifiable", async () => {
  const role = { ...job, title: "Kubernetes Developer" };
  const draft = await buildKit(workspace, role);
  assert.equal(draft.audit.Resume.covered.includes("Kubernetes"), false);
  assert.ok(draft.audit.Resume.unsupportedTerms?.includes("Kubernetes"));
  const edit = await buildKit(workspace, role, undefined, {
    ...draft.docs,
    Resume: draft.docs.Resume + "\nRan Kubernetes for 75 projects.",
  });
  assert.ok(edit.audit.Resume.checks.some((item) => !item.pass));
});

test("separate draft, critique and revision passes use the corrected result", async () => {
  const plan = {
    order: [0],
    summary: "Verified",
    contribution: "Contribution",
    interest: "Interest",
    answers: [],
  };
  const replies = [
    plan,
    { corrections: ["Specific opening"], risks: [] },
    { ...plan, interest: "Revised" },
  ];
  const result = await independentReview(
    async (schema) => schema.parse(replies.shift()),
    {
      evidence: ["Fact"],
      role: "Example",
      employer: "Demo",
      posting: "Fictional",
      voice: "",
      language: "",
      questions: [],
    },
  );
  assert.equal(result.revised.interest, "Revised");
  assert.deepEqual(result.feedback, ["Specific opening"]);
});

test("background AI needs consent, never sends forwards and preserves a truthful draft on quota or invalid output", async (context) => {
  const original = { ...process.env };
  context.after(() => {
    process.env = original;
  });
  Object.assign(process.env, {
    JOB_AGENT_CF_FREE_PLAN: "1",
    JOB_AGENT_CF_ACCOUNT: "0".repeat(32),
    JOB_AGENT_CF_TOKEN: "unit-test",
  });
  const candidate = structuredClone(workspace);
  let calls = 0;
  context.mock.method(
    globalThis,
    "fetch",
    async (input: string, init: RequestInit) => {
      calls++;
      assert.equal(new URL(input).host, "api.cloudflare.com");
      assert.doesNotMatch(
        String(init.body),
        /Fictional Candidate|demo@example/,
      );
      if (calls === 1) return new Response(null, { status: 429 });
      return Response.json({
        success: true,
        result: { response: { order: calls === 2 ? [13] : [0] } },
      });
    },
  );
  await buildKit(candidate, job, "free", undefined, true);
  candidate.preferences.freeAI = true;
  await buildKit(
    candidate,
    { ...job, source: "Telegram" },
    "free",
    undefined,
    true,
  );
  assert.equal(calls, 0);
  for (const engine of [
    "Local tailoring",
    "Local tailoring",
    "Free AI ranking",
  ]) {
    const kit = await buildKit(candidate, job, "free", undefined, true);
    assert.equal(kit.engine, engine);
    assert.match(kit.docs.Resume, /Built an AWS/);
  }
  assert.equal(calls, 3);
});

test("local model passes stay on loopback, propose edits separately and never fill attestations", async (context) => {
  const old = { ...process.env };
  context.after(() => {
    process.env = old;
  });
  Object.assign(process.env, {
    JOB_AGENT_OLLAMA_OFFLINE: "1",
    JOB_AGENT_OLLAMA_MODEL: "example:small",
  });
  const draft = {
    order: [0],
    summary: "A background in Python.",
    interest: "Interested in the developer team.",
    contribution: "I would like to contribute.",
    answers: [{ index: 0, text: "Not a valid answer" }],
  };
  const responses = [
    draft,
    { corrections: ["Use specific evidence"], risks: [] },
    draft,
  ];
  context.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      assert.equal(url, "http://127.0.0.1:11434/api/chat");
      assert.equal(new Headers(options.headers).has("authorization"), false);
      return Response.json({
        done: true,
        message: { content: JSON.stringify(responses.shift()) },
      });
    },
  );
  const kit = await buildKit(workspace, job, "offline");
  assert.equal(kit.suggestions?.length, 2);
  assert.doesNotMatch(kit.docs.Resume, /A background in Python/);
  assert.equal(kit.docs.questions[0].answer, "");
  assert.equal(responses.length, 0);
});
