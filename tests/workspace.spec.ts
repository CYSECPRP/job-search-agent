import { expect, test } from "@playwright/test";
import { fillApplication } from "../extension/form.js";

test.use({
  baseURL: `http://127.0.0.1:${Number(process.env.TEST_PORT || 3219)}`,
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
  const addOpening = async (company: string, title: string) => {
    await page.getByRole("button", { name: "Add job" }).first().click();
    await dialog.getByLabel("Company", { exact: true }).fill(company);
    await dialog.getByLabel("Job title").fill(title);
    await dialog.getByLabel("Location", { exact: true }).fill("Chennai, India");
    await dialog.getByLabel("Contract type").selectOption("Internship");
    await dialog
      .getByLabel("Full job description")
      .fill(
        "Build reporting pipelines using Python and SQL. Kubernetes experience preferred.",
      );
    await dialog
      .getByLabel(/Application questions/)
      .fill("Describe a project *");
    await dialog.getByRole("button", { name: "Add to matches" }).click();
    await expect(page.locator(".job-intro h2")).toHaveText(title);
  };
  await addOpening("Example Labs", "Software Engineer Intern");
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
  const formTab = dialog.getByRole("button", {
    name: "Form answers",
    exact: true,
  });
  const answer = dialog.getByRole("textbox", { name: "Answer", exact: true });
  const project = "Built Python and SQL reporting tools.";
  await formTab.click();
  await answer.fill(project);
  await dialog.getByRole("button", { name: "Resume", exact: true }).click();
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
  await page.getByTitle("Live jobs", { exact: true }).click();
  await addOpening("Northern Labs", "Data Engineering Intern");
  await page.getByRole("button", { name: "Tailor application" }).click();
  await dialog
    .getByRole("button", { name: "Generate application kit" })
    .click();
  await formTab.click();
  await expect(answer).toHaveValue("");
  await dialog.getByText("Previously submitted answers (1)").click();
  await expect(
    dialog.getByText(/Example Labs \/ Software Engineer Intern/),
  ).toBeVisible();
  await expect(answer).toHaveValue("");
  await dialog.getByRole("button", { name: "Use answer" }).click();
  await expect(answer).toHaveValue(project);
  await expect(
    dialog.getByRole("button", { name: "Save version" }),
  ).toBeEnabled();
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

test("Letter intake, automatic preparation, approval inbox and destination review", async ({
  page,
}) => {
  const source = String.raw`\documentclass[letterpaper,10pt]{article}
\begin{document}
\begin{center}\textbf{\Huge Test Candidate} \\
\small +00 0000 00000 \textbar{} \href{mailto:demo@example.org}{demo@example.org} \textbar{} \href{https://linkedin.com/in/example}{LinkedIn} \\
\href{https://github.com/example}{GitHub}
\end{center}
\section{Summary}Previous product targeting at Old Employer.
\section{Education}
\resumeSubheading{Example University}{India}{Computer Science}{2022 -- 2026}
\section{Experience}
\resumeSubheading{Data Intern}{2025}{Example Studio}{Pune}
\resumeItem{Wrote Python and SQL reports.}
\section{Projects}
\resumeProjectHeading{Data tool \textbar{} Python}{\href{https://example.org/demo}{Project}}
\resumeItem{Built documentation checks.}
\section{Product, Research \& Technical Skills}
  extbf{Tools}: SQL, Python
\section{Achievements \& Certifications}
\resumeItem{University project award.}
\end{document}`;
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Sample data" }).click();
  await dialog.getByLabel("Import resume", { exact: true }).setInputFiles({
    name: "sample.tex",
    mimeType: "text/plain",
    buffer: Buffer.from(source),
  });
  await expect(dialog.getByLabel("Resume layout")).toHaveValue("letter-v1");
  await expect(dialog.getByLabel("Portfolio and profile links")).toHaveValue(
    /github.com\/example/,
  );
  await expect(dialog.getByLabel("Full name")).toHaveValue("Test Candidate");
  await dialog.getByRole("checkbox", { name: /reviewed/ }).check();
  await dialog.getByRole("button", { name: "Confirm profile" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Add job" }).first().click();
  await dialog.getByLabel("Company", { exact: true }).fill("Example Labs");
  await dialog.getByLabel("Job title").fill("Data Intern");
  await dialog.getByLabel("Location", { exact: true }).fill("Pune, India");
  await dialog.getByLabel("Contract type").selectOption("Internship");
  await dialog
    .getByLabel("Google Form URL")
    .fill("https://docs.google.com/forms/d/e/sample/viewform");
  await dialog
    .getByLabel("Full job description")
    .fill("Build Python reporting tools for automated data quality checks.");
  await dialog.getByRole("button", { name: "Add to matches" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByTitle("Approval inbox", { exact: true }).click();
  await page
    .getByRole("button", { name: "Review application" })
    .click({ timeout: 20000 });
  await expect(dialog.getByLabel("Editable text")).toHaveValue(
    /Applying for Data Intern at Example Labs/,
  );
  await expect(dialog.getByLabel("Editable text")).not.toHaveValue(
    /Old Employer/,
  );
  await expect(dialog.getByText(/SHA-256/)).toBeVisible();
  const file = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Overleaf source" }).click();
  expect((await file).suggestedFilename()).toMatch(/Resume\.tex$/);
  await dialog.getByRole("button", { name: "Form answers" }).click();
  await dialog
    .getByRole("button", { name: /I verified this employer/ })
    .click();
  await expect(dialog.getByText("Checked by you")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: /Stage fields/ }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: /For review 1/ }),
  ).toBeVisible();
});

test("the browser helper fills only unambiguous permitted fields without submitting", async ({
  page,
}) => {
  const target = "https://docs.google.com/forms/d/e/fixture/viewform";
  await page.route(target, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<form onsubmit="document.title='Submitted';return false">
  <label>Full name<input id="name"></label>
  <div role="listitem"><span role="heading">Email *</span><input id="email" type="email"></div>
  <label>Phone<input id="phone" value="original"></label>
  <label>Salary<input id="salary"></label>
  <label>GitHub<input id="github" type="hidden"></label>
  <label>Location<input id="city"></label><label>Location<input id="other"></label>
  <label>Describe a project<textarea id="answer"></textarea></label>
  <label>Why is visa sponsorship required?<textarea id="sponsor"></textarea></label>
  <label>CV<input type="file" id="resume"></label>
  <button>Submit</button></form>`,
    }),
  );
  await page.goto(target);
  const packet = {
    target,
    expires: Date.now() + 60000,
    answers: [
      { prompt: "describe a project", value: "Built Python reports." },
      { prompt: "why is visa sponsorship required", value: "Private" },
    ],
    fields: {
      name: "Example Person",
      email: "example@example.org",
      phone: "00",
      salary: "private",
      github: "profile",
      location: "Pune",
    },
  };
  expect(await page.evaluate(fillApplication, { ...packet, expires: 1 })).toBe(
    0,
  );
  expect(
    await page.evaluate(fillApplication, { ...packet, target: `${target}2` }),
  ).toBe(0);
  expect(await page.evaluate(fillApplication, packet)).toBe(3);
  await expect(page.locator("#answer")).toHaveValue("Built Python reports.");
  await expect(page.locator("#sponsor")).toHaveValue("");
  await expect(page.locator("#name")).toHaveValue("Example Person");
  await expect(page.locator("#email")).toHaveValue("example@example.org");
  await expect(page.locator("#phone")).toHaveValue("original");
  for (const id of ["salary", "github", "city", "other", "resume"])
    await expect(page.locator(`#${id}`)).toHaveValue("");
  expect(await page.title()).not.toBe("Submitted");
});

test("workbench reviews a saved alert, imports an upstream job and preserves approved evidence", async ({
  page,
}) => {
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Sample data" }).click();
  await dialog.getByLabel("Full name").fill("Test Person");
  await dialog.getByLabel("Email", { exact: true }).fill("test@example.org");
  await dialog
    .getByRole("textbox", { name: "Master resume" })
    .fill(
      "Education\nExample University 2026\n\nProjects\nBuilt Python reports.",
    );
  await dialog.getByLabel(/reviewed/).check();
  await dialog.getByText("Confirm profile").click();
  await expect(dialog).toHaveCount(0);
  await page.getByTitle("Workbench", { exact: true }).click();
  const tools = page.locator(".workbench");
  const tab = async (name: string) =>
    tools.locator(".tabs").getByRole("button", { name, exact: true }).click();
  await tab("Evidence");
  await tools.getByLabel("Title or skill group").fill("Metrics project");
  await tools
    .getByLabel("Source name or project URL")
    .fill("https://example.org/metrics");
  await tools
    .getByLabel("What I did or earned")
    .fill("Built SQL queries for an example dashboard.");
  await tools
    .getByLabel(/Private interview notes/)
    .fill("Private rehearsal details");
  await tools.getByLabel(/Include this fact/).check();
  await expect(tools.getByText("Save evidence")).toBeDisabled();
  await tools.getByLabel(/I verified the source/).check();
  await tools.getByText("Save evidence").click();
  await expect(tools.getByText(/1 in applications/)).toBeVisible();
  await tab("Mail review");
  await tools
    .getByLabel("Email or LinkedIn alert text")
    .fill("https://www.linkedin.com/jobs/view/12345?tracking=example");
  await tools.getByText("Preview import").click();
  await expect(tools.getByText("Import selected jobs (0)")).toBeDisabled();
  await tools.getByText("Select first 1").click();
  await tools.getByText("Import selected jobs (1)").click();
  await expect(tools.getByText(/No new job links/)).toBeVisible();
  await tab("Import jobs");
  await tools.getByLabel("Pipeline rows or job URLs").fill(
    JSON.stringify({
      results: [
        {
          company: "Example Labs",
          title: "Software Intern",
          location: "Pune",
          description: "Use Python and SQL to develop reporting tools.",
          url: "https://example.org/opening",
        },
      ],
    }),
  );
  await tools.getByText("Preview import").click();
  await tools.getByText("Select first 1").click();
  await tools.getByText("Import selected jobs (1)").click();
  await expect(tools.getByText(/No new job links/)).toBeVisible();
  await page.getByTitle("Approval inbox", { exact: true }).click();
  await expect(
    page.getByRole("button", { name: /Needs attention 1/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /For review 1/ })
    .click({ timeout: 20000 });
  await page.getByText("Review application", { exact: true }).click();
  const text = await dialog.getByLabel("Editable text").inputValue();
  expect(text).toContain("Built SQL queries");
  expect(text).not.toContain("Private rehearsal details");
  await dialog.getByText("Review kit", { exact: true }).click();
  const file = page.waitForEvent("download");
  await dialog.getByText("Download private kit archive").click();
  expect((await file).suggestedFilename()).toMatch(/private-kit-.*\.zip$/);
  await expect(
    dialog.getByRole("button", { name: "Mark ready", exact: true }),
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await page.getByTitle("Workbench", { exact: true }).click();
  await tab("Tool index");
  await tools.getByLabel("Selected job").selectOption({
    label: "Example Labs / Software Intern",
  });
  await tools.getByLabel("Command or workflow").fill("/apply");
  for (const [label, section] of [
    ["Form assistance", "Form answers"],
    ["Resume and letters", "Resume"],
  ]) {
    await tools.getByRole("button", { name: `Open ${label}` }).click();
    await expect(
      dialog.getByRole("button", { name: section, exact: true, pressed: true }),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Close dialog" }).click();
  }
  await tools.getByLabel("Command or workflow").fill("/proposal");
  await tools.getByRole("button", { name: "Open Project proposal" }).click();
  await expect(
    dialog.getByRole("combobox", { name: "Draft type" }),
  ).toHaveValue("Proposal");
});

test("workbench templates, salary, portal samples and mode search on mobile", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByTitle("Workbench", { exact: true }).click();
  const tools = page.locator(".workbench");
  for (const tab of [
    "Templates",
    "Pay research",
    "Portal studio",
    "Tool index",
  ]) {
    await tools
      .locator(".tabs")
      .getByRole("button", { name: tab, exact: true })
      .click();
    if (tab === "Templates") {
      await expect(tools.getByText("Save and activate")).toBeDisabled();
      await tools.getByText("Test sample PDFs").click();
      await expect(tools.getByText("Sample extraction")).toBeVisible({
        timeout: 10000,
      });
      await tools.getByText("Save and activate").click();
      await expect(tools.getByText("Active: Candidate brief")).toBeVisible();
    } else if (tab === "Pay research") {
      await tools.getByLabel("Open salary data").setInputFiles({
        name: "test.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "role,monthly,currency\nAnalyst,25000,INR\nAnalyst,35000,INR",
        ),
      });
      await expect(tools.getByText(/3,60,000/)).toBeVisible();
      await tools.getByText("Discard preview").click();
    } else if (tab === "Portal studio") {
      await tools.getByText("Validate sample").click();
      await expect(tools.getByText("Export tested pack")).toBeEnabled();
      await expect(
        tools.getByText("Data Intern", { exact: true }),
      ).toBeVisible();
    } else {
      await tools.getByLabel("Command or workflow").fill("/apply");
      await expect(tools.locator(".data-row")).toHaveCount(2);
      await page.screenshot({
        path: info.outputPath("workbench-mobile.png"),
        animations: "disabled",
      });
    }
    expect(
      await tools.evaluate(
        (element) => element.scrollWidth - element.clientWidth,
      ),
      tab,
    ).toBeLessThanOrEqual(1);
  }
  await tools
    .getByLabel("Command or workflow")
    .fill("/career-ops interview/practice");
  const role = await tools.getByLabel("Selected job").inputValue();
  await tools.getByRole("button", { name: "Open Interview practice" }).click();
  await expect(page.getByLabel("Target role")).toHaveValue(role);
  await expect(page.getByLabel("Your answer")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Target role")).toHaveValue(role);
  await expect(page.getByLabel("Your answer")).toBeVisible();
});

test("workbench learning plans persist, pause and reopen with no external action", async ({
  page,
}, info) => {
  await page.getByTitle("Skill gaps", { exact: true }).click();
  await page.getByText("Schedule milestones").click();
  await expect(page.getByText(/4 new tasks/)).toBeVisible();
  await page.getByTitle("Today", { exact: true }).click();
  await page.getByTitle("Pause task").first().click();
  await page.getByRole("button", { name: "Paused 1" }).click();
  await page.getByTitle("Reopen task").click();
  await page.getByRole("button", { name: "Open 4" }).click();
  await page.reload();
  await expect(page.getByTitle("Complete task")).toHaveCount(4);
  await page.screenshot({
    path: info.outputPath("today-desktop.png"),
    animations: "disabled",
  });
});

test("automation controls persist a draft budget and pause without sending", async ({
  page,
}, info) => {
  await page.getByTitle("Automation", { exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Application agent" }),
  ).toBeVisible();
  const automatic = page.getByLabel("Prepare eligible roles automatically");
  const limit = page.getByRole("slider", { name: "Daily draft limit" });
  await automatic.check();
  await limit.fill("7");
  await page.getByLabel("Search frequency").selectOption("6");
  await page.getByRole("button", { name: "Save automation" }).click();
  await expect(
    page.getByText("Automation settings saved", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(limit).toHaveValue("7");
  await expect(page.getByLabel("Search frequency")).toHaveValue("6");
  await page.screenshot({
    path: info.outputPath("automation.png"),
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Pause all" }).click();
  await expect(automatic).not.toBeChecked();
  await expect(page.getByLabel("Search frequency")).toHaveValue("0");
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(
    page.getByRole("button", { name: "Scan jobs", exact: true }),
  ).toBeVisible();
  expect(
    await page
      .locator(".control-center")
      .evaluate((node) => node.scrollWidth - node.clientWidth),
  ).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: /Source health/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("button", { name: "Run search" })).toBeVisible();
});

test("live jobs and inbox fit desktop and mobile in both themes", async ({
  page,
}, info) => {
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: width === 360 ? 800 : 900 });
    for (const theme of ["dark", "light"]) {
      if (width === 360)
        await page.getByRole("button", { name: "Open navigation" }).click();
      await page
        .getByTitle(theme === "dark" ? "Dark theme" : "Light theme")
        .click();
      if (width === 360)
        await page.getByRole("button", { name: "Close navigation" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath(`${width}-${theme}.png`),
        animations: "disabled",
      });
    }
  }
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByTitle("Approval inbox", { exact: true }).click();
  await page.getByRole("button", { name: /Needs attention/ }).click();
  expect(
    await page
      .locator(".queue-switch")
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
});
