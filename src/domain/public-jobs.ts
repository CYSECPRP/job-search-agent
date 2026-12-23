import { Parser } from "htmlparser2";
import { z } from "zod";
import {
  earlyCareer,
  experienceBand,
  indiaEligibility,
  techFamily,
  techFamilies,
} from "./eligibility.ts";
import {
  sourceFor,
  sourceUrl,
  registeredSource,
  registerSource,
  sourceKey,
} from "./public-sources.ts";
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
  employment: z
    .union([z.string(), z.object({ type: z.string().optional() })])
    .optional()
    .catch(undefined),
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

const instant = z.union([z.iso.datetime(), z.literal("")]);
export const openingSchema = z.strictObject({
  key: z.string().regex(/^[a-z]+-\d{1,40}$/),
  company: listingSchema.shape.company.max(100),
  title: listingSchema.shape.title,
  location: z.string().max(600),
  url: listingSchema.shape.applyUrl.unwrap(),
  posted: instant,
  updated: instant,
  deadline: listingSchema.shape.deadline,
  team: z.string().max(120),
  mode: z.enum(["Remote", "Hybrid", "On-site", ""]),
  level: z.enum(["Internship", "Graduate", ""]),
  india: z.boolean(),
  skills: z.array(z.string().max(100)).max(300),
  family: z.enum(techFamilies).optional(),
  experience: z.enum(["Experienced", "Senior"]).optional(),
  contract: listingSchema.shape.type.optional(),
  origin: z
    .strictObject({
      board: z.string().max(200),
      id: z.string().min(1).max(1800),
    })
    .optional(),
  firstSeen: z.iso.datetime().optional(),
  verified: z.iso.datetime().optional(),
  unconfirmed: z.boolean().optional(),
});
export type Opening = z.infer<typeof openingSchema> & {
  captured?: { description: string; questions: Question[] };
};

export const feedSchema = z.strictObject({
  slug: z.string().max(200),
  registration: registeredSource.optional(),
  checked: instant,
  jobs: z.array(openingSchema).max(50000),
  status: z.enum(["checked", "partial", "unavailable", "pending"]).optional(),
  attempted: z.iso.datetime().optional(),
  completed: z.iso.datetime().optional(),
  continuation: z
    .strictObject({
      offset: z.number().int().min(1).max(50000),
      started: z.iso.datetime(),
      partial: z.boolean(),
    })
    .optional(),
  next: z.iso.datetime().optional(),
});
export type PublicFeed = Omit<z.infer<typeof feedSchema>, "jobs"> & {
  jobs: Opening[];
};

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

export function publicContract(statement: string) {
  if (/\b(?:contract(?:or|ual)?|temporary|freelance)\b/i.test(statement))
    return "Contract";
  if (/\bpart[ _-]?time\b/i.test(statement)) return "Part-time";
  if (/\bfull[ _-]?time\b/i.test(statement)) return "Full-time";
  if (/\bintern(?:ship)?\b/i.test(statement)) return "Internship";
}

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
  const contract = publicContract(
    `${title} ${typeof item.employment === "string" ? item.employment : (item.employment?.type ?? "")}`,
  );
  const level = earlyCareer({
    company,
    title,
    location,
    description,
    type: contract ?? "Unspecified",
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
    family: techFamily(title, description, team),
    contract,
    experience: !level ? experienceBand(title, description) : undefined,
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
  if (job.origin) {
    const source = sourceFor(job.origin.board);
    return (
      !!source &&
      !job.captured &&
      /^index-\d{1,39}$/.test(job.key) &&
      !!job.family &&
      job.india &&
      job.company === source.name &&
      !!job.url &&
      job.url === sourceUrl(source, job.origin.id)
    );
  }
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

export function trustedFeeds(input: unknown) {
  const feeds: PublicFeed[] = [];
  for (const value of z.array(z.unknown()).max(10000).parse(input)) {
    const result = feedSchema.safeParse(value);
    if (!result.success) continue;
    const feed = result.data;
    if (feed.registration) {
      const source = feed.registration;
      if (
        sourceKey(source) !== feed.slug ||
        (source.provider === "Greenhouse" &&
          employers.some((board) => board.slug === source.slug)) ||
        !registerSource(source)
      )
        continue;
    }
    if (
      !sourceFor(feed.slug) &&
      !employers.some((board) => board.slug === feed.slug)
    )
      continue;
    feeds.push({
      ...feed,
      jobs: feed.jobs.filter(
        (job) =>
          validOpening(job) &&
          (job.origin?.board ?? job.key.split("-")[0]) === feed.slug,
      ),
    });
  }
  return feeds;
}

export function visibleJobs(feeds: PublicFeed[], now = Date.now()) {
  const today = new Date(now).toISOString().slice(0, 10);
  const unique = new Map<string, Opening>();
  const owners = new Map<string, string>();
  for (const feed of feeds) {
    for (const job of feed.jobs) {
      if (job.unconfirmed || (job.deadline && job.deadline < today)) continue;
      const key = job.url.includes("?") ? postingLink(job.url) : job.url;
      const owner = owners.get(key);
      if (owner && owner !== feed.slug) continue;
      owners.set(key, feed.slug);
      unique.set(job.key, job);
    }
  }
  return [...unique.values()];
}

export function indexOrigin() {
  if (
    typeof location !== "undefined" &&
    location.origin === "http://127.0.0.1:3010"
  )
    return "http://127.0.0.1:3011";
  const configured = process.env.NEXT_PUBLIC_ROLELANE_INDEX;
  if (!configured || !URL.canParse(configured)) return "";
  const url = new URL(configured);
  return url.protocol === "https:" && url.origin === configured
    ? url.origin
    : "";
}

const changePage = z.strictObject({
  cursor: z.string().regex(/^[a-f0-9-]{36}:\d+$/),
  reset: z.boolean(),
  more: z.boolean(),
  feeds: z.array(z.unknown()).max(60),
});

export const indexRequest = (signal: AbortSignal): RequestInit => ({
  signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  credentials: "omit",
  referrerPolicy: "no-referrer",
  redirect: "error",
  cache: "no-store",
});

export async function pullIndex(
  origin: string,
  prior: PublicFeed[],
  cursor: string,
  signal: AbortSignal,
  onPage?: (feeds: PublicFeed[]) => void,
) {
  const feeds = new Map(prior.map((feed) => [feed.slug, feed]));
  let changed = false;
  for (let count = 0; count < 250; count++) {
    const url = new URL("/v1/feeds", origin);
    if (cursor) url.searchParams.set("after", cursor);
    const response = await fetch(url.href, indexRequest(signal));
    if (response.status === 204 && cursor) break;
    if (!response.ok) throw new Error("Public index unavailable");
    const page = changePage.parse(await response.json());
    if (page.cursor === cursor) throw new Error("Index cursor did not advance");
    if (page.reset) feeds.clear();
    for (const feed of trustedFeeds(page.feeds)) {
      const cached = prior.find((item) => item.slug === feed.slug);
      feeds.set(
        feed.slug,
        feed.status === "pending" && cached?.jobs.length
          ? { ...feed, jobs: cached.jobs }
          : feed,
      );
    }
    changed = true;
    cursor = page.cursor;
    if (!page.more) break;
    if (count === 249) throw new Error("Index exceeded its page budget");
    onPage?.([...feeds.values()]);
  }
  return { feeds: changed ? [...feeds.values()] : prior, cursor };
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
    family: techFamily(title, description),
    experience: experienceBand(title, description),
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

export type RoleDetail = {
  job: Opening;
  description: string;
  questions: Question[];
};

export async function publicDetail(
  job: Opening,
  signal: AbortSignal,
  withQuestions = false,
): Promise<RoleDetail | null> {
  if (job.captured && /^manual-\d+$/.test(job.key)) {
    return {
      job,
      description: job.captured.description,
      questions: job.captured.questions,
    };
  }
  if (job.origin) {
    if (!validOpening(job)) return null;
    const base = indexOrigin();
    if (!base) throw new Error("Live index unavailable");
    const response = await fetch(
      `${base}/v1/jobs/${job.key}`,
      indexRequest(signal),
    );
    if (response.status === 404 || response.status === 410) return null;
    if (!response.ok) throw new Error("Description unavailable");
    const data = z
      .strictObject({
        job: openingSchema,
        description: listingSchema.shape.description,
      })
      .parse(await response.json());
    if (
      !validOpening(data.job) ||
      data.job.key !== job.key ||
      data.job.url !== job.url ||
      data.job.company !== job.company ||
      data.job.origin?.id !== job.origin.id ||
      data.job.origin.board !== job.origin.board
    )
      return null;
    return { ...data, questions: [] as Question[] };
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
