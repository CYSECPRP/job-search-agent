import { convert } from "html-to-text";
import { z } from "zod";
import { warnings } from "../domain/evaluation.ts";
import { day, iso, Problem, type Job } from "../domain/workspace.ts";
import { localMode } from "./store.ts";

const companySchema = z.object({
  company: z.string().min(1),
  url: z.url({ protocol: /^https$/ }).refine((value) => {
    const url = new URL(value);
    return (
      !url.port &&
      !url.username &&
      !url.password &&
      !url.search &&
      /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname)
    );
  }),
});
const examples = [
  { company: "Cloudflare", url: "https://www.cloudflare.com/about-overview/" },
];

export function researchDirectory() {
  const configured = process.env.JOB_AGENT_COMPANY_PAGES;
  return configured
    ? z.array(companySchema).parse(JSON.parse(configured))
    : localMode()
      ? examples
      : [];
}

export function researchUrl(job: Job, directory = researchDirectory()) {
  if (job.source === "Sample") return;
  return directory.find(
    (entry) => entry.company.toLowerCase() === job.company.toLowerCase(),
  )?.url;
}

export function contextFor(job: Job) {
  return job.research &&
    job.research.url === researchUrl(job) &&
    Date.parse(job.research.checked) + 7 * day > Date.now()
    ? job.research
    : undefined;
}

export async function research(job: Job, fetcher = fetch) {
  const url = researchUrl(job);
  if (!url)
    throw new Problem(
      "No approved employer page. Company research is unavailable.",
    );
  try {
    const response = await fetcher(url, {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(9000),
    });
    if (
      !response.ok ||
      !response.body ||
      !response.headers.get("content-type")?.includes("text/html")
    )
      throw new Error();
    const reader = response.body.getReader();
    let size = 0;
    const chunks: Buffer[] = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 2500000) {
        await reader.cancel();
        throw new Error();
      }
      chunks.push(Buffer.from(value));
    }
    const text = convert(Buffer.concat(chunks).toString("utf8"), {
      wordwrap: false,
      selectors: [
        "nav",
        "footer",
        "header",
        "img",
        "script",
        "style",
        "[hidden]",
      ]
        .map((selector) => ({ selector, format: "skip" }))
        .concat([{ selector: "a", format: "inline" }]),
    });
    const paragraphs = text
      .split(/\n+/)
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter(
        (line) =>
          line.length >= 65 &&
          line.length <= 900 &&
          !warnings(line).length &&
          !/cookie|privacy policy|copyright|@|https?:/i.test(line),
      );
    if (!paragraphs.length) throw new Error();
    return {
      url,
      excerpts: [...new Set(paragraphs)].slice(0, 4),
      checked: iso(),
    };
  } catch {
    throw new Problem(
      "No usable official company text was returned. Check the source manually.",
      502,
    );
  }
}

function phrases(text: string) {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return words
    .slice(0, -5)
    .map((_word, index) => words.slice(index, index + 6).join(" "));
}

export function copiedPhrases(
  draft: string,
  original: string,
  confirmed: string,
) {
  const source = new Set(phrases(original));
  const own = new Set(phrases(confirmed));
  return [
    ...new Set(
      phrases(draft).filter((value) => source.has(value) && !own.has(value)),
    ),
  ].slice(0, 4);
}
