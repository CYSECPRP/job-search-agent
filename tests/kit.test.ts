import assert from "node:assert/strict";
import test from "node:test";
import { buildKit, unsupported } from "../src/server/kit.ts";
import {
  checkQuestions,
  countAnswer,
  questionFields,
} from "../src/domain/application.ts";
import { emptyWorkspace, newJob } from "../src/domain/workspace.ts";
import { independentReview } from "../src/server/model.ts";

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
