import assert from "node:assert/strict";
import test from "node:test";
import { sampleWorkspace } from "../src/domain/sample.ts";
import { evaluate } from "../src/domain/evaluation.ts";
import { headings, letterTex, targetedLetter } from "../src/server/letter.ts";
import { readOverleaf } from "../src/server/overleaf.ts";
import { renderLetter, digest } from "../src/server/render.ts";
import { buildKit, kitPdf } from "../src/server/kit.ts";
import { load, readDocument, save } from "../src/server/store.ts";
import { emptyWorkspace } from "../src/domain/workspace.ts";

const workspace = sampleWorkspace();
const candidate = workspace.profile;
candidate.links =
  "https://linkedin.com/in/example https://github.com/example https://example.org";
candidate.phone = "+00-000000";
candidate.cv = `Summary
Previous Employer and proprietary Previous Product. Eager to join Previous Employer.
Education
Example University | Pune, India
B.Tech Computer Science | 8.0 CGPA | 2023-2027
Experience
Cloud & Software Intern | 2025-Present
Example Studio | India
- Wrote SQL reports for support.
- Built AWS automation using Python.
Projects
Platform tools | Python | https://example.org/tools
- Improved build time by 12%.
Product, Research & Technical Skills
Product: User stories, Documentation
Research: Prototyping, Agile
Tools: SQL, AWS, Python
Achievements & Certifications
- Credentials: Cloud foundations`;

test("Letter keeps the supplied macro layout and changes emphasis without mixing employer facts", () => {
  const outputs = ["AWS", "SQL"].map((skill) => {
    const job = {
      ...workspace.jobs[0],
      title: `${skill} intern`,
      description: `Develop tools with ${skill}.`,
    };
    const fit = evaluate(job, candidate, workspace.preferences);
    const text = targetedLetter(candidate, job, fit);
    const source = letterTex(text, candidate, [skill]);
    assert.match(source, /documentclass\[letterpaper,10pt\]/);
    assert.ok(
      source.includes(
        "\\resumeSubheading{Cloud \\& Software Intern}{2025-Present}{Example Studio}{India}",
      ),
    );
    assert.ok(source.includes("\\href{https://example.org/tools}"));
    assert.ok(source.includes("12\\%"));
    assert.ok(source.includes(`\\textbf{${skill}}`));
    assert.doesNotMatch(source, /Previous Employer|Target:|a4paper/);
    const imported = readOverleaf(source);
    assert.equal(headings.filter((name) => imported.includes(name)).length, 6);
    assert.ok(imported.includes("Example Studio | India"));
    return text;
  });
  assert.ok(outputs[0].indexOf("Built AWS") < outputs[0].indexOf("Wrote SQL"));
  assert.ok(outputs[1].indexOf("Built AWS") > outputs[1].indexOf("Wrote SQL"));
});

test("audits the actual Letter PDF, distinguishes local proof from native compilation", async () => {
  const job = workspace.jobs[0];
  const text = targetedLetter(
    candidate,
    job,
    evaluate(job, candidate, workspace.preferences),
  );
  const { letter, audit, bytes } = await renderLetter(
    text,
    candidate,
    ["AWS", "Terraform"],
    ["AWS"],
    new Date().toISOString(),
  );
  assert.equal(letter.digest, digest(bytes));
  assert.equal(audit.pages, 1);
  assert.ok(audit.checks[0].pass);
  assert.ok(audit.checks.find((item) => item.label === "Section order")?.pass);
  assert.ok(
    audit.checks.find((item) => item.label === "Profile and project links")
      ?.pass,
  );
  assert.deepEqual(audit.missing, ["Terraform"]);
  assert.ok(audit.text.includes("Example Studio"));
  if (letter.engine === "pdfLaTeX")
    assert.deepEqual(
      audit.checks.filter((item) => !item.pass),
      [],
    );
  else assert.equal(audit.checks.at(-1)?.pass, false);
});

test("Letter artifacts are owner-only, stable after edits and deleted with the application", async () => {
  const { payload } = await load("letter", emptyWorkspace);
  const job = structuredClone(workspace.jobs[0]);
  payload.profile = { ...candidate, layout: "letter-v1", confirmed: true };
  job.kits = [await buildKit(payload, job)];
  payload.jobs = [job];
  await save("letter", 0, payload);
  const saved = (await load("letter")).payload.jobs[0].kits[0];
  assert.doesNotMatch(
    JSON.stringify(saved.docs),
    /Previous Employer|Previous Product/,
  );
  const hash = saved.letter!.digest;
  assert.equal(digest(await kitPdf("letter", saved, "Resume")), hash);
  await assert.rejects(readDocument("other", hash), /unavailable/);
  payload.profile.name = "Another person";
  await save("letter", 1, payload);
  assert.equal(digest(await kitPdf("letter", saved, "Resume")), hash);
  payload.jobs = [];
  await save("letter", 2, payload);
  await assert.rejects(readDocument("letter", hash), /unavailable/);
});

test("literal TeX-like data never becomes a command, and multi-page edits cannot be approved", async () => {
  const job = workspace.jobs[0];
  const text = targetedLetter(
    candidate,
    job,
    evaluate(job, candidate, workspace.preferences),
  );
  const escaped = letterTex(
    text.replace("Built AWS", String.raw`Built AWS \input{example}`),
    candidate,
    [],
  );
  assert.doesNotMatch(escaped, /\\input\{example\}/);
  const long =
    text + "\n- Improved reporting for the engineering team.".repeat(90);
  const report = await renderLetter(
    long,
    candidate,
    [],
    [],
    new Date().toISOString(),
  );
  assert.ok(report.overflow);
  assert.equal(report.audit.checks[0].pass, false);
});
