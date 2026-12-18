import assert from "node:assert/strict";
import test from "node:test";
import { earlyCareer, indiaEligibility } from "../src/domain/eligibility.ts";
import { sampleWorkspace } from "../src/domain/sample.ts";

test("a reference to an India office is not permission to work remotely from India", () => {
  assert.equal(
    indiaEligibility("Remote", "Our India office is growing."),
    "unconfirmed",
  );
  assert.equal(
    indiaEligibility("Remote", "Open to candidates in India"),
    "eligible",
  );
  assert.equal(indiaEligibility("Remote", "US only"), "excluded");
  assert.equal(indiaEligibility("Bengaluru", ""), "eligible");
  assert.equal(
    indiaEligibility("Remote, India", "Not available in India"),
    "excluded",
  );
});

test("company boilerplate is not a technical responsibility", () => {
  const role = {
    ...sampleWorkspace().jobs[0],
    type: "Full-time" as const,
    description:
      "A global software platform for payments. 0-2 years of experience. Maintain people data and coordinate hiring.",
  };
  for (const title of [
    "People Support Associate (Recruitment Coordination)",
    "People Support Associate (Talent Mobility)",
    "Office assistant",
    "Senior Software Engineer",
  ])
    assert.equal(earlyCareer({ ...role, title }), undefined);
  assert.equal(
    earlyCareer({
      ...role,
      title: "Graduate Associate",
      description:
        "About us: a startup. Responsibilities: build APIs in Python.",
    }),
    "Graduate",
  );
  assert.equal(
    earlyCareer({ ...role, title: "Product Manager Intern" }),
    "Internship",
  );
});
