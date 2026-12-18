import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { chromium, expect } from "@playwright/test";
import {
  employers,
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
      if (url.origin === "https://boards-api.greenhouse.io" && !url.search) {
        const headers = { "Access-Control-Allow-Origin": "*" };
        if (url.pathname.endsWith("/stripe/jobs/98765"))
          return route.fulfill({ json: role, headers });
        if (url.pathname.endsWith("/stripe/jobs"))
          return route.fulfill({ status: 503, headers });
        if (url.pathname.endsWith("/jobs"))
          return route.fulfill({ json: { jobs: [] }, headers });
      }
      unexpected.push(url.pathname);
      return route.abort();
    });
    await page.goto(base);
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
    await page.locator(".job-row .bookmark").click();
    await page.setViewportSize({ width: 320, height: 720 });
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
    await dialog.getByLabel("Status at Stripe").selectOption("Interview");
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
