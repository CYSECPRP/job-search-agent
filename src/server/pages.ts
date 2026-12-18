import { access, readdir, readFile, writeFile } from "node:fs/promises";
import { Parser } from "htmlparser2";
import {
  employers,
  publicFeed,
  type PublicFeed,
} from "../domain/public-jobs.ts";

const output = new URL("../../out/", import.meta.url);
const base = new URL("https://cysecprp.github.io/job-search-agent/");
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

const feeds: PublicFeed[] = [];
for (let start = 0; start < employers.length; start += 3) {
  const batch = employers.slice(start, start + 3);
  const results = await Promise.allSettled(
    batch.map((board) =>
      publicFeed(board, AbortSignal.timeout(30000), undefined, true),
    ),
  );
  results.forEach((result, index) => {
    if (result.status === "fulfilled") feeds.push(result.value);
    else console.warn(`Board unavailable: ${batch[index].name}`);
  });
}
const jobs = feeds.flatMap((feed) => feed.jobs);
if (!jobs.length)
  throw new Error("No verified listings. Keep the previous deployment.");
await writeFile(new URL("openings.json", output), JSON.stringify(feeds));
console.log(
  `Indexed ${jobs.length} openings at ${feeds.length} employers, ${jobs.filter((job) => job.india).length} in India.`,
);
