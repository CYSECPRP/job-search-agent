import { z } from "zod";
import { securityTie, techFamilies } from "./eligibility.ts";
import { visibleJobs, type Opening, type PublicFeed } from "./public-jobs.ts";

export const searchFilters = z.object({
  query: z.string().max(150).default(""),
  location: z.string().max(90).default(""),
  country: z.enum(["India", "Worldwide"]).default("India"),
  family: z
    .enum(["All tech", "All roles", ...techFamilies])
    .default("All tech"),
  contract: z
    .enum(["All types", "Full-time", "Part-time", "Contract", "Apprenticeship"])
    .default("All types"),
  level: z
    .enum([
      "All levels",
      "Early career",
      "Internship",
      "Graduate",
      "Experienced",
      "Senior",
    ])
    .default("All levels"),
  mode: z
    .enum(["Work mode", "Remote", "Hybrid", "On-site"])
    .default("Work mode"),
  company: z.string().max(100).default("All companies"),
  sort: z
    .enum(["Recommended", "Newest", "First seen", "Company"])
    .default("Recommended"),
  posted: z
    .enum(["Any time", "1 hour", "24 hours", "3 days", "7 days", "30 days"])
    .default("Any time"),
});
export type SearchFilters = z.infer<typeof searchFilters>;
export const defaultFilters = searchFilters.parse({});
export const agentRules = searchFilters.extend({
  enabled: z.boolean().default(false),
  level: searchFilters.shape.level.default("Early career"),
  exclude: z.string().max(250).default(""),
  minimum: z.number().int().min(0).max(100).default(0),
  daily: z.number().int().min(1).max(30).default(5),
  interval: z
    .union([z.literal(5), z.literal(15), z.literal(30), z.literal(60)])
    .default(15),
});
export type AgentRules = z.infer<typeof agentRules>;
const key = z.string().regex(/^[a-z]+-\d+$/);
export const agentState = z.object({
  rules: agentRules.prefault({}),
  queue: z.array(key).max(100).default([]),
  dismissed: z.array(key).max(2000).default([]),
  day: z.string().default(""),
  prepared: z.array(key).max(30).default([]),
  checked: z.string().optional(),
});
export type AgentState = z.infer<typeof agentState>;

const city = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replaceAll("bengaluru", "bangalore")
    .replaceAll("gurugram", "gurgaon")
    .replaceAll("trivandrum", "thiruvananthapuram")
    .replaceAll("cochin", "kochi")
    .replaceAll("mysore", "mysuru")
    .replaceAll("vizag", "visakhapatnam");
const alternatives = (text: string) =>
  text
    .toLowerCase()
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

export function skillCoverage(job: Opening, skills: string[]) {
  if (!skills.length || !job.skills.length) return undefined;
  const matched = job.skills.filter((skill) => skills.includes(skill)).length;
  return Math.round((100 * matched) / job.skills.length);
}

export function rankedJobs(
  jobs: Opening[],
  filters: SearchFilters,
  skills: string[],
  now = Date.now(),
) {
  const place = alternatives(filters.location).map(city);
  const queries = alternatives(filters.query).map((phrase) =>
    phrase.split(/\s+/),
  );
  const today = new Date(now).toISOString().slice(0, 10);
  const hours =
    parseInt(filters.posted, 10) * (filters.posted.includes("hour") ? 1 : 24);
  const matched = jobs.filter((job) => {
    if (job.unconfirmed || (job.deadline && job.deadline < today)) return false;
    if (filters.country === "India" && !job.india) return false;
    if (
      filters.family !== "All roles" &&
      (filters.family === "All tech"
        ? !job.family
        : filters.family !== job.family)
    )
      return false;
    if (
      filters.contract !== "All types" &&
      (filters.contract === "Apprenticeship"
        ? !/\bapprentice(?:ship)?s?\b/i.test(job.title)
        : filters.contract !== job.contract)
    )
      return false;
    if (
      place.length &&
      !place.some((value) => city(job.location).includes(value))
    )
      return false;
    if (filters.company !== "All companies" && job.company !== filters.company)
      return false;
    if (filters.mode !== "Work mode" && job.mode !== filters.mode) return false;
    if (
      filters.level === "Early career"
        ? !job.level
        : filters.level !== "All levels" &&
          filters.level !== job.level &&
          filters.level !== job.experience
    )
      return false;
    if (
      hours &&
      !(
        Date.parse(job.posted) >= now - hours * 3600000 &&
        Date.parse(job.posted) <= now
      )
    )
      return false;
    if (!queries.length) return true;
    const index =
      `${job.title} ${job.company} ${job.team} ${job.location} ${job.skills.join(" ")}`.toLowerCase();
    return queries.some((words) => words.every((word) => index.includes(word)));
  });
  const scores = new Map(
    matched.map((job) => [job.key, skillCoverage(job, skills) ?? 0]),
  );
  return matched.sort((left, right) => {
    if (filters.sort === "Company")
      return (
        left.company.localeCompare(right.company) ||
        left.title.localeCompare(right.title)
      );
    const recent = right.posted.localeCompare(left.posted);
    if (filters.sort === "First seen")
      return (
        (right.firstSeen ?? "").localeCompare(left.firstSeen ?? "") || recent
      );
    if (filters.sort === "Newest") return recent;
    return (
      Number(!!right.level) - Number(!!left.level) ||
      scores.get(right.key)! - scores.get(left.key)! ||
      recent ||
      securityTie(right.title) - securityTie(left.title)
    );
  });
}

export function freshJobs(feeds: PublicFeed[], now = Date.now()) {
  const fresh = feeds.filter(
    (feed) => feed.status !== "unavailable" && feed.status !== "pending",
  );
  return visibleJobs(
    fresh.map((feed) => ({
      ...feed,
      jobs: feed.jobs.filter((job) => {
        if (feed.status === "partial" && !job.verified) return false;
        const checked = Date.parse(job.verified ?? feed.checked);
        return !job.unconfirmed && checked <= now && now - checked < 120000;
      }),
    })),
    now,
  );
}

export function matchesRules(
  job: Opening,
  rules: AgentRules,
  skills: string[],
  now = Date.now(),
) {
  if (rules.minimum && (skillCoverage(job, skills) ?? 0) < rules.minimum)
    return false;
  const text = `${job.title} ${job.company} ${job.team}`.toLowerCase();
  if (alternatives(rules.exclude).some((term) => text.includes(term)))
    return false;
  return rankedJobs([job], rules, skills, now).length === 1;
}

export function planReview(
  state: AgentState,
  feeds: PublicFeed[],
  skills: string[],
  applied: string[],
  now = Date.now(),
): AgentState {
  const { rules } = state;
  if (!rules.enabled || (rules.minimum && !skills.length)) return state;
  const day = new Date(now).toISOString().slice(0, 10);
  const prepared = state.day === day ? [...state.prepared] : [];
  const queue = state.queue.filter((id) => !applied.includes(id));
  const blocked = new Set([
    ...state.dismissed,
    ...queue,
    ...applied,
    ...prepared,
  ]);
  const live = freshJobs(feeds, now);
  for (const job of rankedJobs(live, rules, skills, now)) {
    if (prepared.length >= rules.daily || queue.length >= 100) break;
    if (blocked.has(job.key) || !matchesRules(job, rules, skills, now))
      continue;
    blocked.add(job.key);
    queue.push(job.key);
    prepared.push(job.key);
  }
  return {
    ...state,
    day,
    prepared,
    queue,
    checked: new Date(now).toISOString(),
  };
}
