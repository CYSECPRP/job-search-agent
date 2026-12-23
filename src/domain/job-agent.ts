import { z } from "zod";
import { securityTie } from "./eligibility.ts";
import type { Opening, PublicFeed } from "./public-jobs.ts";

export const searchFilters = z.object({
  query: z.string().max(150).default(""),
  location: z.string().max(90).default(""),
  country: z.enum(["India", "Worldwide"]).default("India"),
  level: z
    .enum(["All levels", "Early career", "Internship", "Graduate"])
    .default("All levels"),
  mode: z
    .enum(["Work mode", "Remote", "Hybrid", "On-site"])
    .default("Work mode"),
  company: z.string().max(100).default("All companies"),
  sort: z.enum(["Recommended", "Newest", "Company"]).default("Recommended"),
  posted: z
    .enum(["Any time", "24 hours", "3 days", "7 days", "30 days"])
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
    .replaceAll("gurugram", "gurgaon");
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
    filters.posted === "24 hours" ? 24 : parseInt(filters.posted, 10) * 24;
  const matched = jobs.filter((job) => {
    if (job.deadline && job.deadline < today) return false;
    if (filters.country === "India" && !job.india) return false;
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
        : filters.level !== "All levels" && filters.level !== job.level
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
    if (filters.sort === "Newest") return recent;
    return (
      Number(!!right.level) - Number(!!left.level) ||
      scores.get(right.key)! - scores.get(left.key)! ||
      recent ||
      securityTie(right.title) - securityTie(left.title)
    );
  });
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
  const excluded = alternatives(rules.exclude);
  const live = feeds
    .filter((feed) => Math.abs(now - Date.parse(feed.checked)) < 120000)
    .flatMap((feed) => feed.jobs);
  for (const job of rankedJobs(live, rules, skills, now)) {
    if (prepared.length >= rules.daily || queue.length >= 100) break;
    if (
      blocked.has(job.key) ||
      (skillCoverage(job, skills) ?? 0) < rules.minimum
    )
      continue;
    const text = `${job.title} ${job.company} ${job.team}`.toLowerCase();
    if (excluded.some((term) => text.includes(term))) continue;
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
