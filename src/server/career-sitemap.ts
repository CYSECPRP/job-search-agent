import { createHash } from "node:crypto";
import { Parser } from "htmlparser2";
import { indiaEligibility } from "../domain/eligibility.ts";
import { sourceUrl, type PublicSource } from "../domain/public-sources.ts";
import { Problem } from "../domain/workspace.ts";
import { publicText } from "./catalog.ts";

export function careerLinks(board: PublicSource, xml: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("Unsupported sitemap");
  const rows = new Map<string, string>();
  let tag = "";
  let link = "";
  let changed = "";
  new Parser(
    {
      onopentag(name) {
        tag = name;
        if (name === "url") {
          link = "";
          changed = "";
        }
      },
      ontext(text) {
        if (tag === "loc") link += text;
        if (tag === "lastmod") changed += text;
      },
      onclosetag(name) {
        tag = "";
        if (name !== "url") return;
        const url = sourceUrl(board, link.trim());
        if (!url || url.length > 1000) return;
        const hint = new URL(url).pathname.replaceAll("-", " ");
        if (indiaEligibility(hint, "") !== "eligible" && !/-IND[-/]/.test(url))
          return;
        rows.set(url, changed.trim().slice(0, 10));
        if (rows.size > 50000) throw new Error("Oversized careers sitemap");
      },
    },
    { xmlMode: true, decodeEntities: true },
  ).end(xml);
  if (!rows.size) throw new Error("No eligible career links");
  return [...rows].sort((left, right) => right[1].localeCompare(left[1]));
}

export function careerPosting(board: PublicSource, url: string, html: string) {
  if (sourceUrl(board, url) !== url) return;
  let title = "";
  let description = "";
  let field = "";
  let button = "";
  let address = url;
  let label = "";
  const values = new Map<string, string>();
  const stack: string[] = [];
  new Parser({
    onopentag(name, attrs) {
      if (stack.length > 100) throw new Error("Job page too deeply nested");
      const classes = attrs.class?.split(/\s+/) ?? [];
      if (name === "link" && attrs.rel === "canonical" && attrs.href)
        address = attrs.href;
      let part = stack.at(-1) ?? "";
      if (
        part === "hidden" ||
        ["script", "style", "noscript"].includes(name) ||
        "hidden" in attrs
      )
        part = "hidden";
      else if (attrs.itemprop === "title" || attrs.itemprop === "description")
        part = attrs.itemprop;
      else if (classes.includes("joblayouttoken-label")) {
        label = "";
        part = "label";
      } else if (classes.includes("rtltextaligneligible") && label) {
        field = label.trim().toLowerCase().replace(/:$/, "");
        part = "value";
      } else if (
        name === "button" &&
        classes.includes("unify-apply-now") &&
        !("disabled" in attrs)
      )
        part = "apply";
      stack.push(part);
    },
    ontext(text) {
      switch (stack.at(-1)) {
        case "title":
          title += text;
          break;
        case "description":
          description += text + " ";
          break;
        case "label":
          label += text;
          break;
        case "value":
          values.set(field, (values.get(field) ?? "") + text);
          break;
        case "apply":
          button += text;
          break;
      }
    },
    onclosetag() {
      stack.pop();
    },
  }).end(html);
  const location = [values.get("city"), values.get("state/province")]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");
  if (
    !location ||
    !title.trim() ||
    description.trim().length < 30 ||
    !/apply\s+now/i.test(button)
  )
    return;
  if (
    sourceUrl(board, address) !== address ||
    address.split("/").at(-2) !== url.split("/").at(-2)
  )
    return;
  const date = values.get("posting start date")?.trim() ?? "";
  return {
    id: createHash("sha256").update(address).digest("hex"),
    title: title.trim(),
    company_name: board.name,
    jobUrl: address,
    location,
    descriptionPlain: description.replace(/\s+/g, " ").trim(),
    publishedAt: /^(?:\d{4}-\d\d-\d\d|[a-z]{3,9} \d{1,2}, \d{4})$/i.test(date)
      ? date
      : "",
  };
}

const inventories = new Map<
  string,
  { checked: number; links: [string, string][] }
>();

export async function sitemapPage(
  board: PublicSource,
  offset: number,
  limit: (response: Response) => void,
  id?: string,
) {
  const feed = board.feed!;
  async function detail(url: string) {
    if (sourceUrl(board, url) !== url)
      throw new Error("Unapproved career path");
    let moved: string | undefined;
    const html = await publicText(
      url,
      2000000,
      { redirect: "manual" },
      (response) => {
        limit(response);
        if (![301, 302, 307, 308].includes(response.status)) return;
        const target = response.headers.get("location");
        if (!target || id) return;
        const next = new URL(target, url);
        if (
          next.origin === new URL(url).origin &&
          sourceUrl(board, next.href) === next.href
        )
          moved = next.href;
      },
    ).catch((error) => {
      if (!moved) throw error;
      return publicText(moved, 2000000, {}, limit);
    });
    return careerPosting(board, moved ?? url, html);
  }
  if (id) {
    const item = await detail(id);
    return item ? [item] : [];
  }
  let inventory = inventories.get(feed.url);
  if (!inventory || Date.now() - inventory.checked > 900000) {
    const links = careerLinks(
      board,
      await publicText(feed.url, 16000000, {}, limit),
    );
    if (inventory) {
      const known = new Map(inventory.links);
      const additions = links.filter(
        ([link, date]) => known.get(link) !== date,
      );
      if (additions.length) {
        const changed = new Set(additions.map(([link]) => link));
        const unchanged = links.filter(([link]) => !changed.has(link));
        unchanged.splice(offset, 0, ...additions);
        links.splice(0, links.length, ...unchanged);
      }
    }
    inventory = { links, checked: Date.now() };
    inventories.set(feed.url, inventory);
  }
  const batch = inventory.links.slice(offset, offset + 3);
  const rows = [];
  let partial = !batch.length;
  for (const [url] of batch) {
    try {
      const posting = await detail(url);
      if (posting) rows.push(posting);
      else partial = true;
    } catch (error) {
      if (error instanceof Problem && error.status === 410) continue;
      throw error;
    }
  }
  const last = offset + batch.length;
  return {
    rows,
    partial,
    next: last < inventory.links.length ? last : undefined,
  };
}
