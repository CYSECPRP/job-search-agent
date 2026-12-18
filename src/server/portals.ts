import { Parser } from "htmlparser2";
import { z } from "zod";
import { boardSchema, Problem } from "../domain/workspace.ts";
import { markdownLeads } from "../domain/exchange.ts";

export const portalSchema = z.strictObject({
  slug: boardSchema.shape.slug.refine((slug) => !slug.includes(".")),
  company: z.string().trim().min(1).max(200),
  format: z
    .enum(["JSON-LD", "RSS/Atom", "JSON", "Markdown"])
    .default("JSON-LD"),
  fields: z
    .partialRecord(
      z.enum([
        "title",
        "url",
        "description",
        "location",
        "employmentType",
        "datePosted",
        "validThrough",
      ]),
      z.string().regex(/^[a-z][a-z0-9_-]{0,60}$/i),
    )
    .optional(),
  hosts: z
    .array(z.string().regex(/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i))
    .max(12)
    .optional(),
  minutes: z.number().int().min(1).max(1440).optional(),
  url: z
    .url({ protocol: /^https$/ })
    .max(1800)
    .refine((value) => {
      const url = new URL(value);
      return (
        !url.username &&
        !url.password &&
        !url.port &&
        /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(url.hostname) &&
        !/(?:^|\.)(?:linkedin\.com|localhost|local)$/i.test(url.hostname)
      );
    }),
});
export const portals = () =>
  z
    .array(portalSchema)
    .max(100)
    .parse(JSON.parse(process.env.JOB_AGENT_PORTALS || "[]"));
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};
const string = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

function syndicated(text: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text))
    throw new Problem("Only plain RSS or Atom is supported.");
  const entries: Record<string, string>[] = [];
  let entry: Record<string, string> | undefined;
  const tags: string[] = [];
  const parser = new Parser(
    {
      onopentag(tag, attrs) {
        if (tags.length >= 40 || entries.length > 3000)
          throw new Problem("Feed exceeds parsing limits.");
        tags.push(tag);
        if (tag === "item" || tag === "entry")
          entry = Object.create(null) as Record<string, string>;
        if (
          entry &&
          tag === "link" &&
          attrs.href &&
          (!attrs.rel || attrs.rel === "alternate")
        )
          entry.link = attrs.href;
      },
      ontext(value) {
        if (!entry) return;
        const name =
          tags[
            tags.findLastIndex((tag) => tag === "entry" || tag === "item") + 1
          ];
        if (name) entry[name] = (entry[name] ?? "") + value;
      },
      onclosetag(tag) {
        tags.pop();
        if (entry && (tag === "item" || tag === "entry")) {
          entries.push(entry);
          entry = undefined;
        }
      },
    },
    { xmlMode: true, decodeEntities: true },
  );
  parser.end(text);
  return entries;
}

export function portalRows(slug: string, source: string) {
  const portal = portals().find((item) => item.slug === slug);
  if (!portal) throw new Problem("Employer feed is not enabled.");
  return parseFeed(portal, source);
}

export function parseFeed(
  portal: z.infer<typeof portalSchema>,
  source: string,
) {
  const records: Record<string, unknown>[] = [];
  const visit = (node: unknown, depth = 0) => {
    if (depth > 10 || records.length >= 3000)
      throw new Problem("Portal feed too large or too deeply nested.");
    if (Array.isArray(node)) {
      for (const value of node) visit(value, depth + 1);
      return;
    }
    const record = object(node);
    if ([record["@type"]].flat().includes("JobPosting")) records.push(record);
    else
      for (const key of ["@graph", "itemListElement", "item", "mainEntity"])
        if (record[key]) visit(record[key], depth + 1);
  };
  if (portal.format !== "JSON-LD") {
    const data =
      portal.format === "RSS/Atom"
        ? syndicated(source)
        : portal.format === "Markdown"
          ? markdownLeads(source)
          : JSON.parse(source);
    const values = Array.isArray(data)
      ? data
      : (data?.results ?? data?.jobs ?? data?.items);
    if (!Array.isArray(values) || values.length > 3000)
      throw new Problem("Expected a supported list of jobs.");
    for (const item of values) {
      const row = object(item);
      const field = (key: keyof NonNullable<typeof portal.fields>) =>
        string(row[portal.fields?.[key] ?? key]);
      records.push({
        title: field("title") || string(row.role),
        url: field("url") || string(row.link),
        description:
          field("description") ||
          string(row["content:encoded"] ?? row.content ?? row.summary),
        jobLocation: field("location") || string(row["job:location"]),
        employmentType: field("employmentType") || string(row.type),
        datePosted:
          field("datePosted") ||
          string(row.published ?? row.pubDate ?? row.updated),
        validThrough: field("validThrough") || string(row.deadline),
        jobLocationType: row.remote === true ? "TELECOMMUTE" : "",
      });
    }
  } else if (/^\s*(?:\{|\[)/.test(source)) visit(JSON.parse(source));
  else {
    let data: string | undefined;
    const parser = new Parser({
      onopentag(name, attributes) {
        if (
          name === "script" &&
          attributes.type?.split(";")[0].trim().toLowerCase() ===
            "application/ld+json"
        )
          data = "";
      },
      ontext(value) {
        if (data !== undefined) data += value;
      },
      onclosetag(name) {
        if (name !== "script" || data === undefined) return;
        try {
          visit(JSON.parse(data));
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
        data = undefined;
      },
    });
    parser.end(source);
  }
  if (!records.length)
    throw new Problem(
      "No structured openings published. Check the employer source.",
    );
  return records.flatMap((record) => {
    const address =
      string(record.url ?? record["@id"]) ||
      (records.length === 1 ? portal.url : "");
    if (!address || !URL.canParse(address, portal.url)) return [];
    const url = new URL(address, portal.url);
    if (
      url.protocol !== "https:" ||
      url.port ||
      (url.origin !== new URL(portal.url).origin &&
        !portal.hosts?.includes(url.hostname)) ||
      url.username ||
      url.password
    )
      return [];
    const remote = record.jobLocationType === "TELECOMMUTE";
    const places =
      remote && record.applicantLocationRequirements
        ? record.applicantLocationRequirements
        : record.jobLocation;
    const locations = [places].flat().map((place) => {
      const entry = object(place);
      const location = object(entry.address ?? entry);
      const country =
        string(location.addressCountry) ||
        string(object(location.addressCountry).name);
      return [
        string(place),
        string(entry.name),
        string(location.addressLocality),
        string(location.addressRegion),
        country === "IN" ? "India" : country,
      ]
        .filter(Boolean)
        .join(", ");
    });
    const salary = object(record.baseSalary);
    const rate = object(salary.value);
    const amount =
      rate.value ??
      (rate.minValue && rate.maxValue
        ? `${rate.minValue} - ${rate.maxValue}`
        : "");
    return [
      {
        company_name: portal.company,
        incomplete: string(record.description).length < 30,
        title: record.title,
        descriptionHtml: record.description,
        employmentType: [record.employmentType].flat().join(" "),
        isRemote: remote,
        locations,
        jobUrl: url.href,
        publishedAt: record.datePosted,
        application_deadline: record.validThrough,
        salaryDescriptionPlain: amount
          ? `${string(salary.currency)} ${amount} / ${string(rate.unitText)}`
          : "",
      },
    ];
  });
}
