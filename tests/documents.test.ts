import test from "node:test";
import assert from "node:assert/strict";
import {
  importText,
  inspect,
  latex,
  pdf,
  word,
} from "../src/server/documents.ts";
import { emptyWorkspace, iso } from "../src/domain/workspace.ts";

const profile = {
  ...emptyWorkspace().profile,
  name: "Asha Rao",
  email: "asha@example.org",
  phone: "0000",
  links: "https://example.org/portfolio",
};
const text = `${profile.name}\n${profile.email} | ${profile.phone}\n${profile.links}\nEXPERIENCE\nExample Studio 2024-2025\n- Improved task efficiency by 15% with Python and AWS.`;

test("actual PDF retains contacts, dates, keywords and order; overlong output fails", async () => {
  const created = iso();
  const audit = await inspect(text, "Resume", "Classic", created, profile, [
    "Python",
    "IAM",
  ]);
  assert.deepEqual(
    audit.checks.filter((check) => !check.pass),
    [],
  );
  assert.deepEqual(audit.missing, ["IAM"]);
  assert.deepEqual(
    await pdf(text, "Classic", created),
    await pdf(text, "Classic", created),
  );
  const long = await inspect(
    text.repeat(20),
    "Resume",
    "Classic",
    created,
    profile,
    [],
  );
  assert.equal(long.checks[0].pass, false);
});

test("round-trips Word and PDF, rejects empty imports and escapes TeX", async () => {
  const docx = await word(text);
  const resume = await pdf(text, "Compact", iso());
  assert.match(
    await importText(new File([Uint8Array.from(docx)], "cv.docx")),
    /2024-2025/,
  );
  assert.match(
    await importText(new File([Uint8Array.from(resume)], "cv.pdf")),
    /asha@example.org/,
  );
  await assert.rejects(importText(new File([], "blank.txt")));
  assert.ok(latex(text).includes("15\\%"));
});
