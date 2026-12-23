import { access, readdir, readFile, writeFile } from "node:fs/promises";
import { Parser } from "htmlparser2";
import { strToU8, zipSync } from "fflate";
import { publicSite } from "../../extension/form.js";
import {
  employers,
  indexOrigin,
  pullIndex,
  trustedFeeds,
  type PublicFeed,
} from "../domain/public-jobs.ts";
import { indexBoards } from "./public-index.ts";
import { snapshot } from "../worker/public-index.ts";
import { resumeSnapshot, visibleJobs, type IndexState } from "./index-state.ts";

const output = new URL("../../out/", import.meta.url);
const base = new URL(publicSite);
const html = await readFile(new URL("index.html", output), "utf8");
const assets: URL[] = [];
new Parser({
  onopentag(tag, attributes) {
    if (!["link", "script", "img"].includes(tag)) return;
    const path = attributes.src ?? attributes.href;
    if (path) assets.push(new URL(path, base));
  },
}).end(html);
if (
  !assets.length ||
  (await readdir(output)).includes("api") ||
  html.includes("/api/workspace")
)
  throw new Error("Only the static public job board can be deployed to Pages.");
for (const url of assets) {
  if (!url.href.startsWith(base.href))
    throw new Error("Asset outside GitHub Pages path");
  await access(new URL(url.pathname.slice(base.pathname.length), output));
}

const origin =
  process.env.ROLELANE_LOCAL_SNAPSHOT === "1" && !process.env.CI
    ? "http://127.0.0.1:3011"
    : indexOrigin();
if (process.env.NEXT_PUBLIC_ROLELANE_INDEX && !origin)
  throw new Error(
    "Use an exact HTTPS public index origin without a trailing slash.",
  );
let feeds: PublicFeed[];
if (origin) {
  feeds = (await pullIndex(origin, [], "", AbortSignal.timeout(60000))).feeds;
} else {
  const previous = new Map<string, IndexState>();
  try {
    const response = await fetch(new URL("openings.json", base), {
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(12000),
    });
    if (response.ok) {
      for (const feed of trustedFeeds(await response.json()))
        previous.set(feed.slug, resumeSnapshot(feed));
    }
  } catch {
    console.warn("No previous public snapshot available");
  }
  const refreshed = await snapshot(indexBoards, previous);
  feeds = [...refreshed.values()].map((state) => state.feed);
  if (
    !feeds.some(
      (feed) =>
        feed.checked && feed.checked !== previous.get(feed.slug)?.feed.checked,
    )
  )
    throw new Error("No fresh employer checks. Keep the previous deployment.");
}
const jobs = visibleJobs(feeds);
if (!jobs.length)
  throw new Error("No verified listings. Keep the previous deployment.");
await writeFile(new URL("openings.json", output), JSON.stringify(feeds));
const extension = new URL("../../extension/", import.meta.url);
const manifest = JSON.parse(
  await readFile(new URL("manifest.json", extension), "utf8"),
);
manifest.externally_connectable.matches = [`${publicSite}*`];
const assistant = zipSync({
  "manifest.json": strToU8(JSON.stringify(manifest, null, 2)),
  "boards.json": strToU8(JSON.stringify(employers)),
  "form.js": await readFile(new URL("form.js", extension)),
  "background.js": await readFile(new URL("background.js", extension)),
});
await writeFile(new URL("rolelane-assistant.zip", output), assistant);
const indiaTech = jobs.filter((job) => job.india && job.family);
console.log(
  `Indexed ${indiaTech.length} India tech openings at ${new Set(indiaTech.map((job) => job.company)).size} employers. ${feeds.filter((feed) => feed.status === "checked").length} complete, ${feeds.filter((feed) => feed.status === "partial").length} partial, ${feeds.filter((feed) => !feed.checked || feed.status === "unavailable").length} pending or unavailable.`,
);
