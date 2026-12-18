import { expect, test } from "@playwright/test";

test.use({
  baseURL: `http://127.0.0.1:${Number(process.env.TEST_PORT || 3000)}`,
  channel: process.platform === "win32" ? "msedge" : undefined,
  viewport: { width: 1366, height: 840 },
});

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sample data" })).toBeVisible();
});

test("confirmed import, saved job, kit, edit, PDF, explicit submission and interview", async ({
  page,
}) => {
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Sample data" }).click();
  await dialog.getByLabel("Import resume", { exact: true }).setInputFiles({
    name: "fictional.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "Ria Example\nria@example.org\nPROJECTS\nBuilt Python and SQL reporting tools and documented a Linux deployment.\nEDUCATION\nExample University 2023-2027",
    ),
  });
  await expect(dialog.getByLabel("Full name")).toHaveValue("Ria Example");
  await expect(
    dialog.getByRole("button", { name: "Confirm profile" }),
  ).toBeDisabled();
  await dialog.getByRole("checkbox", { name: /reviewed/ }).check();
  await dialog.getByRole("button", { name: "Confirm profile" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".job-row")).toHaveCount(0);
  await page.getByRole("button", { name: "Add job" }).first().click();
  await dialog.getByLabel("Company", { exact: true }).fill("Example Labs");
  await dialog.getByLabel("Job title").fill("Software Engineer Intern");
  await dialog.getByLabel("Location", { exact: true }).fill("Chennai, India");
  await dialog.getByLabel("Contract type").selectOption("Internship");
  await dialog
    .getByLabel("Full job description")
    .fill(
      "Build reporting pipelines using Python and SQL. Kubernetes experience preferred.",
    );
  await dialog.getByRole("button", { name: "Add to matches" }).click();
  await expect(page.locator(".job-intro h2")).toHaveText(
    "Software Engineer Intern",
  );
  await page
    .locator(".results")
    .getByRole("button", { name: "Save Example Labs role" })
    .click();
  await expect(page.locator(".job-row .bookmark")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Tailor application" }).click();
  await dialog
    .getByRole("button", { name: "Generate application kit" })
    .click();
  await expect(dialog.getByText("Missing: Kubernetes")).toBeVisible();
  const editable = dialog.getByLabel("Editable text");
  const resume = await editable.inputValue();
  expect(resume).toContain("Ria Example");
  expect(resume).not.toContain("Kubernetes");
  await editable.fill(
    resume.replace(
      "documented a Linux deployment",
      "wrote documentation for a Linux deployment",
    ),
  );
  await dialog.getByRole("button", { name: "Save version" }).click();
  await expect(dialog.getByLabel("Kit version").locator("option")).toHaveCount(
    2,
  );
  await dialog.getByLabel("Document view").selectOption("PDF preview");
  const pageImage = dialog.getByRole("img", { name: "Resume page 1" });
  await expect(pageImage).toBeVisible({ timeout: 10000 });
  const ink = await pageImage.evaluate((image: HTMLImageElement) => {
    const canvas = document.createElement("canvas");
    canvas.width = 500;
    canvas.height = 700;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0, 500, 700);
    return context
      .getImageData(0, 0, 500, 700)
      .data.filter((value, index) => index % 4 === 0 && value < 200).length;
  });
  expect(ink).toBeGreaterThan(200);
  expect(ink).toBeLessThan(100000);
  const file = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download Resume as pdf" }).click();
  expect((await file).suggestedFilename()).toMatch(/Resume\.pdf$/);
  await dialog.getByRole("button", { name: "Review kit" }).click();
  await expect(
    dialog.getByRole("button", { name: "Mark ready" }),
  ).toBeDisabled();
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Mark ready" }).click();
  await expect(dialog.getByText(/Nothing has been submitted/)).toBeVisible();
  await dialog.getByRole("button", { name: "Record submission" }).click();
  await expect(
    dialog.getByRole("button", { name: "Save update" }),
  ).toBeDisabled();
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Save update" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByTitle("Applications", { exact: true }).click();
  await expect(page.locator(".stage-info .tag")).toHaveText("Applied");
  await page.getByTitle("Review employer reply").click();
  await dialog
    .getByLabel("Reply text", { exact: false })
    .fill("Thank you. Please complete this assessment.");
  await expect(dialog.getByText("Suggested stage: Assessment")).toBeVisible();
  await dialog
    .getByLabel("Reply text", { exact: false })
    .fill(
      "Unfortunately, following your assessment the team has decided to move on.",
    );
  await expect(dialog.getByText(/Unclear reply/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".stage-info .tag")).toHaveText("Applied");
  await page.getByRole("button", { name: "Update", exact: true }).click();
  await dialog.getByRole("combobox").selectOption("Interview");
  await dialog.getByRole("button", { name: "Save update" }).click();
  await dialog.locator("input[type=datetime-local]").fill("2030-01-15T12:30");
  await dialog.getByRole("button", { name: "Save interview" }).click();
  await page.getByText("Practice now").click();
  await page
    .getByLabel("Your answer")
    .fill(
      "During a project I needed to report results. I built a tool and saved time.",
    );
  await page.getByText("Check STAR structure").click();
  await page.getByText("Save and continue").click();
  await expect(page.getByText(/Question 2 of/)).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Interview prep" }),
  ).toBeVisible();
  await expect(
    page.getByText("Example Labs", { exact: false }).last(),
  ).toBeVisible();
});

test("small-screen shortlist, search, mobile details, navigation and scan dialog", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("searchbox").fill("stripe");
  await expect(page.locator(".job-row")).toHaveCount(1);
  await page.locator(".job-select").click();
  await expect(page.locator(".job-intro h2")).toHaveText(/New Grad/);
  await page.getByRole("button", { name: "Match report" }).click();
  await expect(page.getByText(/Confirmed skills/)).toBeVisible();
  await page.getByRole("button", { name: "All jobs" }).click();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByTitle("Today", { exact: true }).click();
  await page.getByRole("button", { name: "Scan jobs" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Preferences" }).click();
  await page.getByLabel("Save as campaign").fill("Test campaign");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Scan jobs" }).click();
  await page.getByRole("button", { name: "Preferences" }).click();
  await expect(
    page.getByRole("button", { name: "Test campaign", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(
    await page
      .locator(".modal-body")
      .evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
  ).toBe(true);
});
