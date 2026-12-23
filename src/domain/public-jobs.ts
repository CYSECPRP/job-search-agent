import { Parser } from "htmlparser2";
import { z } from "zod";
import { earlyCareer, indiaEligibility } from "./eligibility.ts";
import { termsIn } from "./evaluation.ts";
import { questionFields } from "./application.ts";
import { listingSchema, Problem, type Question } from "./workspace.ts";

export const employers = [
  {
    slug: "stripe",
    name: "Stripe",
    url: "https://stripe.com/jobs/search?gh_jid={id}",
  },
  {
    slug: "okta",
    name: "Okta",
    url: "https://www.okta.com/company/careers/job-listing/?gh_jid={id}",
  },
  {
    slug: "mongodb",
    name: "MongoDB",
    url: "https://www.mongodb.com/careers/job/?gh_jid={id}",
  },
  {
    slug: "databricks",
    name: "Databricks",
    url: "https://databricks.com/company/careers/open-positions/job?gh_jid={id}",
  },
  {
    slug: "cloudflare",
    name: "Cloudflare",
    url: "https://boards.greenhouse.io/cloudflare/jobs/{id}?gh_jid={id}",
  },
  {
    slug: "rubrik",
    name: "Rubrik",
    url: "https://www.rubrik.com/company/careers/departments/job.{id}?gh_jid={id}",
  },
  {
    slug: "twilio",
    name: "Twilio",
    url: "https://job-boards.greenhouse.io/twilio/jobs/{id}",
  },
  {
    slug: "coinbase",
    name: "Coinbase",
    url: "https://www.coinbase.com/careers/positions/{id}?gh_jid={id}",
  },
  {
    slug: "zscaler",
    name: "Zscaler",
    url: "https://job-boards.greenhouse.io/zscaler/jobs/{id}",
  },
  {
    slug: "cloudsek",
    name: "CloudSEK",
    url: "https://job-boards.greenhouse.io/cloudsek/jobs/{id}",
  },
  {
    slug: "hackerrank",
    name: "HackerRank",
    url: "https://job-boards.greenhouse.io/hackerrank/jobs/{id}",
  },
  {
    slug: "alphasense",
    name: "AlphaSense",
    url: "https://job-boards.greenhouse.io/alphasense/jobs/{id}",
  },
  {
    slug: "inmobi",
    name: "InMobi",
    url: "https://job-boards.greenhouse.io/inmobi/jobs/{id}",
  },
  {
    slug: "gravitonresearchcapital",
    name: "Graviton Research Capital",
    url: "https://job-boards.greenhouse.io/gravitonresearchcapital/jobs/{id}",
  },
  {
    slug: "gleanwork",
    name: "Glean",
    url: "https://job-boards.greenhouse.io/gleanwork/jobs/{id}",
  },
  {
    slug: "rockstargames",
    name: "Rockstar Games",
    url: "https://job-boards.greenhouse.io/rockstargames/jobs/{id}",
  },
  {
    slug: "datadog",
    name: "Datadog",
    url: "https://careers.datadoghq.com/detail/{id}/?gh_jid={id}",
  },
  {
    slug: "druva",
    name: "Druva",
    url: "https://www.druva.com/why-druva/explore/careers/jobs/{id}/?gh_jid={id}",
  },
] as const;
export type Employer = (typeof employers)[number];

const sourceJob = z.object({
  id: z.number().int().positive(),
  internal_job_id: z.number().int().positive().optional(),
  absolute_url: z.url({ protocol: /^https$/ }).max(1200),
  title: z.string().trim().min(1).max(250),
  location: z.object({ name: z.string().max(600) }).nullish(),
  first_published: z.string().nullish(),
  updated_at: z.string().nullish(),
  application_deadline: z.string().nullish(),
  content: z.string().max(200000).nullish(),
  departments: z.array(z.object({ name: z.string() })).optional(),
  questions: z
    .array(
      z.object({
        label: z.string(),
        required: z.boolean().optional(),
        fields: z.array(z.object({ type: z.string() })),
      }),
    )
    .optional()
    .catch(undefined),
});

export type Opening = {
  captured?: { description: string; questions: Question[] };
  key: string;
  company: string;
  title: string;
  location: string;
  url: string;
  posted: string;
  updated: string;
  deadline: string;
  team: string;
  mode: "Remote" | "Hybrid" | "On-site" | "";
  level: "Internship" | "Graduate" | "";
  india: boolean;
  skills: string[];
};

export type PublicFeed = { slug: string; checked: string; jobs: Opening[] };

function descriptionText(content: string) {
  const parts: string[] = [];
  let hidden = 0;
  const parser = new Parser({
    onopentag(tag) {
      if (["style", "script", "noscript"].includes(tag)) hidden++;
      if (hidden) return;
      if (tag === "br") parts.push("\n");
      if (tag === "li") parts.push("\n- ");
    },
    ontext(text) {
      if (!hidden) parts.push(text.replace(/\s+/g, " "));
    },
    onclosetag(tag) {
      if (["style", "script", "noscript"].includes(tag)) hidden--;
      if (!hidden && /^(?:p|div|ul|ol|h[1-6])$/.test(tag)) parts.push("\n\n");
    },
  });
  parser.end(
    content.includes("&lt;")
      ? content
          .replaceAll("&lt;", "<")
          .replaceAll("&gt;", ">")
          .replaceAll("&amp;", "&")
      : content,
  );
  return parts
    .join("")
    .replace(/ *\n[ \n]+/g, "\n\n")
    .trim()
    .slice(0, 32000);
}

const date = (value?: string | null) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : "";

function opening(board: Employer, raw: unknown, previous?: Opening) {
  const result = sourceJob.safeParse(raw);
  if (!result.success) return;
  const item = result.data;
  const url = board.url.replaceAll("{id}", String(item.id));
  if (item.absolute_url !== url) return;
  const deadline = date(item.application_deadline).slice(0, 10);
  if (deadline && deadline < new Date().toISOString().slice(0, 10)) return;
  const key = `${board.slug}-${item.id}`;
  const updated = date(item.updated_at);
  const location = item.location?.name.trim() ?? "";
  if (
    !item.content &&
    previous?.key === key &&
    updated &&
    previous.updated === updated &&
    previous.title === item.title &&
    previous.location === location &&
    previous.deadline === deadline &&
    previous.url === url
  )
    return { job: previous, description: "" };
  const description = descriptionText(item.content ?? "");
  const title = item.title;
  const modeText = `${location} ${title}`;
  const mode = /\bhybrid\b/i.test(modeText)
    ? "Hybrid"
    : /\bon[ -]?site\b/i.test(modeText)
      ? "On-site"
      : /\bremote\b/i.test(modeText)
        ? "Remote"
        : "";
  const company = board.name;
  const team = item.departments?.[0]?.name.slice(0, 120) ?? "";
  const level = earlyCareer({
    company,
    title,
    location,
    description,
    type: "Unspecified",
    mode: mode || "Unspecified",
    salary: "",
    deadline,
    url,
  });
  const job: Opening = {
    key,
    title,
    company,
    location,
    url,
    updated,
    deadline,
    team,
    mode,
    posted: date(item.first_published),
    level: level ?? "",
    india: indiaEligibility(location, description) === "eligible",
    skills: termsIn(
      `${title}\n${team}\n${description.split(/equal opportunity/i)[0]}`,
    ),
  };
  return { job, description };
}

export function parseOpenings(
  board: Employer,
  input: unknown,
  prior?: PublicFeed,
): PublicFeed {
  const { jobs } = z
    .object({ jobs: z.array(z.unknown()).max(5000) })
    .parse(input);
  const previous = new Map(prior?.jobs.map((job) => [job.key, job]));
  const unique = new Map<string, Opening>();
  for (const raw of jobs) {
    const old =
      typeof raw === "object" &&
      raw &&
      "id" in raw &&
      typeof raw.id === "number"
        ? previous.get(`${board.slug}-${raw.id}`)
        : undefined;
    const entry = opening(board, raw, old);
    if (entry) unique.set(entry.job.key, entry.job);
  }
  if (jobs.length && !unique.size)
    throw new Error(`No verifiable listings from ${board.name}`);
  return {
    slug: board.slug,
    checked: new Date().toISOString(),
    jobs: [...unique.values()],
  };
}

function request(board: Employer, path: string, signal: AbortSignal) {
  return fetch(
    `https://boards-api.greenhouse.io/v1/boards/${board.slug}/jobs${path}`,
    {
      signal,
      redirect: "error",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    },
  );
}

export async function publicFeed(
  board: Employer,
  signal: AbortSignal,
  prior?: PublicFeed,
  detailed = false,
) {
  const response = await request(
    board,
    detailed ? "?content=true" : "",
    signal,
  );
  if (!response.ok) throw new Error(`Could not refresh ${board.name}`);
  return parseOpenings(board, await response.json(), prior);
}

export function validOpening(job: Opening) {
  const parts = job.key.match(/^([a-z]+)-(\d+)$/);
  const board = employers.find((item) => item.slug === parts?.[1]);
  return (
    !job.captured &&
    !!parts &&
    !!board &&
    job.company === board.name &&
    job.url === board.url.replaceAll("{id}", parts[2])
  );
}

export const captureSchema = listingSchema
  .pick({
    company: true,
    title: true,
    location: true,
    description: true,
    deadline: true,
  })
  .extend({
    url: listingSchema.shape.applyUrl.unwrap(),
    prompts: z.string().trim().max(7500).default(""),
  });

export function postingLink(value: string) {
  const link = new URL(value);
  link.hash = "";
  for (const key of [...link.searchParams.keys()]) {
    if (/^(?:utm_|gh_src$|trackingId$|ref$|source$)/i.test(key))
      link.searchParams.delete(key);
  }
  link.searchParams.sort();
  return link.href;
}

export async function captureOpening(input: unknown) {
  const data = captureSchema.parse(input);
  const url = postingLink(data.url);
  const { title, company, location, description, deadline } = data;
  const time = new Date().toISOString();
  if (deadline && deadline < time.slice(0, 10))
    throw new Problem("This deadline has passed.");
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(url),
  );
  const mode = /\bhybrid\b/i.test(location)
    ? "Hybrid"
    : /\bremote\b/i.test(location)
      ? "Remote"
      : "";
  const prompts = data.prompts.split(/\r?\n/).filter((line) => line.trim());
  if (prompts.length > 30 || prompts.some((line) => line.length > 250))
    throw new Problem("Use up to 30 questions of 250 characters each.");
  const job: Opening = {
    key: `manual-${new DataView(digest).getBigUint64(0)}`,
    captured: { description, questions: questionFields(prompts) },
    company,
    title,
    url: data.url,
    location,
    deadline,
    mode,
    posted: "",
    updated: time,
    team: "Imported by you",
    level:
      earlyCareer({
        ...data,
        mode: mode || "Unspecified",
        type: "Unspecified",
        salary: "",
      }) ?? "",
    india: indiaEligibility(location, description) === "eligible",
    skills: termsIn(`${title}\n${description}`),
  };
  return job;
}

export async function publicDetail(
  job: Opening,
  signal: AbortSignal,
  withQuestions = false,
) {
  if (job.captured && /^manual-\d+$/.test(job.key)) {
    return {
      job,
      description: job.captured.description,
      questions: job.captured.questions,
    };
  }
  const [slug, id] = job.key.split("-");
  const board = employers.find((item) => item.slug === slug);
  if (!board || !validOpening(job)) return null;
  const response = await request(
    board,
    `/${id}${withQuestions ? "?questions=true" : ""}`,
    signal,
  );
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok) throw new Error("Description unavailable");
  const data = await response.json();
  const entry = opening(board, data);
  if (!entry || entry.job.key !== job.key || entry.job.url !== job.url)
    return null;
  const prompts = withQuestions ? (sourceJob.parse(data).questions ?? []) : [];
  const questions = prompts
    .slice(0, 60)
    .flatMap((item) => {
      if (
        !item.fields.some((field) =>
          ["input_text", "textarea"].includes(field.type),
        )
      )
        return [];
      const prompt = descriptionText(item.label).trim();
      if (
        !prompt ||
        prompt.length > 250 ||
        /^(?:first name|last name|full name|e-?mail|phone|location|(?:upload )?(?:resume(?:\s*\/\s*cv)?|cv|cover letter))\s*\*?$/i.test(
          prompt,
        )
      )
        return [];
      return questionFields([prompt]).map((field) => ({
        ...field,
        required: !!item.required || field.required,
      }));
    })
    .slice(0, 30);
  return { ...entry, questions };
}

export type RoleDetail = NonNullable<Awaited<ReturnType<typeof publicDetail>>>;
