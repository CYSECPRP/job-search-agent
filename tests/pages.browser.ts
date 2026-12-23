import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { chromium, expect } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import {
  employers,
  indexOrigin,
  parseOpenings,
  type PublicFeed,
} from "../src/domain/public-jobs.ts";

test("Pages serves real job metadata and keeps search, matching and confirmation local", async () => {
  const root = resolve("out");
  const base = "https://rolelane.test/job-search-agent/";
  const deployed: PublicFeed[] = JSON.parse(
    await readFile(resolve(root, "openings.json"), "utf8"),
  );
  const jobs = deployed.flatMap((feed) => feed.jobs);
  assert.ok(jobs.length);
  assert.equal(new Set(jobs.map((job) => job.key)).size, jobs.length);
  assert.ok(jobs.every((job) => !Object.hasOwn(job, "description")));
  const role = {
    id: 98765,
    title: "Software Intern",
    location: { name: "Bangalore" },
    absolute_url: "https://stripe.com/jobs/search?gh_jid=98765",
    content: "<p>Develop Python applications using SQL.</p>",
    updated_at: "2026-01-02T12:00:00Z",
  };
  const feed = parseOpenings(employers[0], { jobs: [role] });
  let live = false;
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : undefined,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 860 },
    });
    const unexpected: string[] = [];
    page.on("pageerror", (error) => unexpected.push(error.message));
    await page.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (
        request.method() !== "GET" ||
        request.url().includes("PRIVATE_TEST")
      ) {
        unexpected.push(request.method());
        return route.abort();
      }
      if (url.href.startsWith(base)) {
        const name = decodeURIComponent(
          url.pathname.slice(new URL(base).pathname.length),
        );
        if (name === "openings.json") return route.fulfill({ json: [feed] });
        const path = resolve(root, name || "index.html");
        if (path.startsWith(root + sep)) return route.fulfill({ path });
      }
      if (
        indexOrigin() &&
        url.origin === indexOrigin() &&
        url.pathname === "/v1/feeds"
      ) {
        const version =
          Number(url.searchParams.get("after")?.split(":")[1] ?? 0) + 1;
        return route.fulfill({
          headers: { "Access-Control-Allow-Origin": "*" },
          json: {
            feeds: [
              {
                ...feed,
                status: live ? "checked" : "unavailable",
                checked: new Date().toISOString(),
              },
            ],
            reset: version === 1,
            cursor: `00000000-0000-4000-8000-000000000000:${version}`,
            more: false,
          },
        });
      }
      if (
        url.origin === "https://boards-api.greenhouse.io" &&
        ["", "?questions=true"].includes(url.search)
      ) {
        const headers = { "Access-Control-Allow-Origin": "*" };
        if (url.pathname.endsWith("/stripe/jobs/98765") && url.search)
          return route.fulfill({
            json: {
              ...role,
              questions: [
                { label: "Why this role?", fields: [{ type: "textarea" }] },
                {
                  label: "Confirm your agreement to the NDA",
                  fields: [{ type: "input_text" }],
                },
              ],
            },
            headers,
          });
        if (url.pathname.endsWith("/stripe/jobs/98765"))
          return route.fulfill({ json: role, headers });
        if (url.pathname.endsWith("/stripe/jobs"))
          return live
            ? route.fulfill({ json: { jobs: [role] }, headers })
            : route.fulfill({ status: 503, headers });
        if (url.pathname.endsWith("/jobs"))
          return route.fulfill({ json: { jobs: [] }, headers });
      }
      unexpected.push(url.pathname);
      return route.abort();
    });
    await page.goto(base);
    if (indexOrigin())
      await expect(page.locator(".source-status")).toContainText(
        "Index online",
      );
    else
      await expect(page.getByText(/Refresh unavailable: Stripe/)).toBeVisible();
    await expect(page.locator(".public-description")).toContainText(
      "Develop Python",
    );
    await page.getByLabel("Search jobs", { exact: true }).fill("No such job");
    await expect(page.locator(".job-row")).toHaveCount(0);
    await page.getByLabel("Search jobs", { exact: true }).fill("Python");
    await page.getByLabel("City or location").fill("Bengaluru");
    await expect(page.locator(".job-row")).toHaveCount(1);
    await page.getByRole("button", { name: "Match skills" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Skills to match").fill("PRIVATE_TEST Python SQL");
    await dialog.getByRole("button", { name: "Match jobs" }).click();
    await expect(page.getByText(/2 of 2 role keywords matched/)).toBeVisible();
    await page.getByRole("button", { name: "Set up agent" }).click();
    await dialog.getByRole("button", { name: "Start agent" }).click();
    await expect(page.getByTitle("Refresh jobs")).toBeEnabled();
    await expect(page.getByRole("button", { name: "Review 0" })).toBeVisible();
    live = true;
    await page.getByTitle("Refresh jobs").click();
    await page.getByRole("button", { name: "Review 1" }).click();
    await page.getByRole("button", { name: "My profile" }).click();
    await dialog.getByLabel("Full name").fill("PRIVATE_TEST");
    await dialog
      .getByLabel("Email", { exact: true })
      .fill("applicant@example.org");
    await dialog
      .getByLabel("Master resume")
      .fill(
        "Projects\nBuilt Python applications using SQL for class reporting.",
      );
    await dialog.getByLabel(/Prepare drafts automatically/).check();
    await dialog.getByLabel(/I checked the contact/).check();
    await dialog.getByRole("button", { name: "Use profile" }).click();
    await page.getByRole("button", { name: "Review kit" }).click();
    await expect(dialog.getByLabel("Edit Resume")).toHaveValue(
      /Software Intern at Stripe/,
    );
    await dialog.getByRole("button", { name: "Answers", exact: true }).click();
    await expect(dialog.getByText(/Personal response required/)).toBeVisible();
    await expect(dialog.getByRole("textbox")).toHaveCount(1);
    await dialog
      .getByRole("button", { name: "Documents", exact: true })
      .click();
    const reviewed = dialog.getByLabel(/I reviewed/);
    await reviewed.check();
    await dialog
      .getByLabel("Edit Resume")
      .fill(
        "PRIVATE_TEST\nBuilt Python and SQL tools.\nSoftware Intern at Stripe",
      );
    await expect(reviewed).not.toBeChecked();
    await reviewed.check();
    const download = page.waitForEvent("download", { timeout: 15000 });
    await dialog.getByRole("button", { name: "Download kit" }).click();
    const files = unzipSync(await readFile(await (await download).path()));
    assert.match(strFromU8(files["Resume.txt"]), /Built Python and SQL tools/);
    assert.match(
      strFromU8(unzipSync(files["Resume.docx"])["word/document.xml"]),
      /PRIVATE_TEST/,
    );
    assert.ok(files["CV.docx"] && files["Cover-letter.docx"]);
    await page.keyboard.press("Escape");
    await page.getByTitle("Pause agent").click();
    await expect(page.locator(".flight-label")).toContainText("Paused");
    await page.locator(".job-row .bookmark").click();
    await page.setViewportSize({ width: 320, height: 720 });
    await expect(page.locator(".job-intro h2")).toHaveText(role.title);
    await page.getByRole("button", { name: "Fit report" }).click();
    await expect(page.getByText(/weighted coverage/)).toBeVisible();
    await page.getByRole("button", { name: "Outreach" }).click();
    await expect(page.getByLabel("Unsent draft")).toHaveValue(
      /Software Intern at Stripe/,
    );
    await page.getByRole("button", { name: "All results" }).click();
    await page.locator(".job-select").click();
    await expect(
      page.getByRole("link", { name: "Apply at Stripe" }),
    ).toHaveAttribute("href", role.absolute_url);
    await expect(
      page.getByRole("button", { name: "Applications 0" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Track", exact: true }).click();
    const record = dialog.getByRole("button", { name: "Record application" });
    await expect(record).toBeDisabled();
    await dialog.getByRole("checkbox").check();
    await record.click();
    const reminder = page.waitForEvent("download");
    await dialog.getByTitle("Calendar reminder for Stripe").click();
    assert.match(
      await readFile(await (await reminder).path(), "utf8"),
      /BEGIN:VCALENDAR/,
    );
    await dialog.getByLabel("Status at Stripe").selectOption("Interview");
    await expect(dialog.getByTitle("Calendar reminder for Stripe")).toHaveCount(
      0,
    );
    const history = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "AI Job Search CSV" }).click();
    assert.match(
      await readFile(await (await history).path(), "utf8"),
      /interview/,
    );
    await page.keyboard.press("Escape");
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Interview", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Saved 1" })).toBeVisible();
    await page.getByRole("button", { name: "Applications 1" }).click();
    await dialog.getByTitle("Remove Stripe record").click();
    await expect(dialog.getByText("No applications recorded.")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "All results" }).click();
    await page.getByRole("button", { name: "Dark theme" }).click();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.ok(
      await page.evaluate(
        () => !JSON.stringify(localStorage).includes("PRIVATE_TEST"),
      ),
    );
    assert.deepEqual(unexpected, []);
  } finally {
    await browser.close();
  }
});

test("a new employer appears without enabling the agent, survives disconnect and disappears on closure", async () => {
  const root = resolve("out");
  const base = "http://127.0.0.1:3010/job-search-agent/";
  const api = "http://127.0.0.1:3011";
  const registration = {
    provider: "Lever",
    slug: "examplelabs",
    name: "Example Labs",
  };
  const slug = "Lever:examplelabs";
  const posted = new Date().toISOString();
  const job = {
    key: "index-4736",
    origin: { board: slug, id: "senior-8" },
    title: "Senior Data Engineer",
    company: registration.name,
    url: "https://jobs.lever.co/examplelabs/senior-8",
    location: "Hyderabad, India",
    family: "Data & AI",
    experience: "Senior",
    level: "",
    contract: "Contract",
    team: "Platform",
    updated: "",
    mode: "Hybrid",
    deadline: "",
    india: true,
    skills: ["SQL"],
    posted,
  };
  let version = 1;
  const browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : undefined,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    await page.clock.install();
    const unexpected: string[] = [];
    page.on("pageerror", (error) => unexpected.push(error.message));
    await page.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() === "GET" && url.href.startsWith(base)) {
        const path = decodeURIComponent(
          url.pathname.slice(new URL(base).pathname.length),
        );
        if (path === "openings.json") return route.fulfill({ json: [] });
        const file = resolve(root, path || "index.html");
        if (file.startsWith(root + sep)) return route.fulfill({ path: file });
      }
      if (request.method() === "GET" && url.origin === api) {
        const headers = { "Access-Control-Allow-Origin": "*" };
        if (url.pathname === "/v1/feeds") {
          if (version === 3) return route.fulfill({ status: 503, headers });
          return route.fulfill({
            headers,
            json: {
              reset: version === 1,
              more: false,
              cursor: `00000000-0000-4000-8000-000000000000:${version}`,
              feeds: [
                {
                  slug,
                  registration,
                  checked: posted,
                  status: "checked",
                  jobs: version === 2 ? [job] : [],
                },
              ],
            },
          });
        }
        if (url.pathname === `/v1/jobs/${job.key}`)
          return route.fulfill({
            headers,
            json: {
              job,
              description:
                "Implement reliable SQL data pipelines for merchants.",
            },
          });
      }
      unexpected.push(url.pathname);
      return route.abort();
    });
    await page.goto(base);
    await expect(page.locator(".source-status")).toContainText("Index online");
    await expect(page.locator(".job-row")).toHaveCount(0);
    version = 2;
    await page.clock.fastForward(15100);
    await expect(page.locator(".job-row")).toContainText(job.title);
    await page.locator(".source-status").click();
    await page.getByLabel("Search employers").fill("Example Labs");
    await page.locator(".directory-row").click();
    await expect(page.getByLabel("Company", { exact: true })).toHaveValue(
      "Example Labs",
    );
    await page.locator(".job-select").click();
    await expect(page.locator(".public-description")).toContainText(
      "SQL data pipelines",
    );
    await expect(
      page.getByRole("link", { name: "Apply at Example Labs" }),
    ).toHaveAttribute("href", job.url);
    await page.getByRole("button", { name: "All results" }).click();
    version = 3;
    await page.clock.fastForward(15100);
    await expect(page.getByText(/Live index unavailable/)).toBeVisible();
    await expect(page.locator(".job-row")).toContainText("Cached");
    await expect(page.locator(".job-row")).toHaveCount(1);
    version = 4;
    await page.clock.fastForward(15100);
    await expect(page.locator(".job-row")).toHaveCount(0);
    await expect(page.locator(".flight-label")).toContainText("Off");
    assert.deepEqual(unexpected, []);
  } finally {
    await browser.close();
  }
});
