import assert from "node:assert/strict";
import test from "node:test";
import { indiaEligibility } from "../src/domain/eligibility.ts";

test("a reference to an India office is not permission to work remotely from India", () => {
  assert.equal(indiaEligibility("Remote", "Our India office is growing."), "unconfirmed");
  assert.equal(indiaEligibility("Remote", "Open to candidates in India"), "eligible");
  assert.equal(indiaEligibility("Remote", "US only"), "excluded");
  assert.equal(indiaEligibility("Bengaluru", ""), "eligible");
  assert.equal(indiaEligibility("Remote, India", "Not available in India"), "excluded");
});
