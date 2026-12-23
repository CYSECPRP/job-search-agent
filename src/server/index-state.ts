import { type PublicFeed } from "../domain/public-jobs.ts";
export { visibleJobs } from "../domain/public-jobs.ts";
import { type PublicSource } from "../domain/public-sources.ts";
import {
  FeedLimit,
  feedKey,
  readIndexPage,
  type IndexPage,
} from "./public-index.ts";

export type IndexState = {
  feed: PublicFeed;
  offset?: number;
  seen?: string[];
  partial?: boolean;
  failures?: number;
  etag?: string;
};

export function initialState(board: PublicSource): IndexState {
  return {
    feed: { slug: feedKey(board), checked: "", jobs: [], status: "pending" },
  };
}

export function resumeSnapshot(feed: PublicFeed): IndexState {
  const cursor = feed.continuation;
  if (!cursor) return { feed };
  return {
    feed,
    offset: cursor.offset,
    partial: cursor.partial,
    seen: feed.jobs
      .filter((job) => job.verified && job.verified >= cursor.started)
      .map((job) => job.key),
  };
}

export function reconcilePage(
  board: PublicSource,
  state: IndexState,
  page: IndexPage | Error,
  now = Date.now(),
): IndexState {
  const attempted = new Date(now).toISOString();
  const today = attempted.slice(0, 10);
  const nextAfter = (seconds: number) =>
    new Date(now + seconds * 1000).toISOString();
  const old = state.feed;
  const current = old.jobs.filter(
    (job) => !job.deadline || job.deadline >= today,
  );
  if (page instanceof Error) {
    const failures = Math.min(8, (state.failures ?? 0) + 1);
    const delay = Math.max(
      (board.minutes ?? 1) * 60,
      Math.min(21600, 300 * 2 ** (failures - 1)),
      page instanceof FeedLimit ? page.after : 0,
    );
    return {
      ...state,
      failures,
      feed: {
        ...old,
        jobs: current,
        attempted,
        status: "unavailable",
        next: nextAfter(delay),
      },
    };
  }
  const jobs = new Map(current.map((job) => [job.key, job]));
  const seen = new Set(state.seen);
  const more = page.next !== undefined;
  const partial = !!(state.partial || page.partial);
  const complete = !more && !partial;
  const incoming = page.unchanged
    ? current.filter((job) => !job.unconfirmed)
    : page.jobs;
  for (const job of incoming) {
    if (job.deadline && job.deadline < today) continue;
    const prior = jobs.get(job.key);
    if (prior && prior.url !== job.url)
      throw new Error("A posting key changed destination");
    seen.add(job.key);
    jobs.set(job.key, {
      ...job,
      firstSeen: prior?.firstSeen ?? attempted,
      verified: attempted,
      unconfirmed: false,
    });
  }
  if (complete) {
    for (const [key, job] of jobs) {
      if (seen.has(key)) continue;
      if (job.unconfirmed) jobs.delete(key);
      else jobs.set(key, { ...job, unconfirmed: true });
    }
  }
  const minutes = Math.max(
    board.minutes ?? 1,
    more ? 1 : partial ? 15 : !jobs.size ? 60 : jobs.size >= 5 ? 5 : 15,
  );
  return {
    feed: {
      slug: old.slug,
      registration: old.registration,
      checked: attempted,
      attempted,
      jobs: [...jobs.values()],
      status: complete ? "checked" : "partial",
      completed: complete ? attempted : old.completed,
      continuation: page.next
        ? {
            offset: page.next,
            started: old.continuation?.started ?? attempted,
            partial,
          }
        : undefined,
      next: nextAfter(minutes * 60),
    },
    offset: page.next,
    seen: more ? [...seen] : undefined,
    partial: more && partial,
    etag: complete ? page.etag : undefined,
  };
}

export type SourceTask = { board: PublicSource; state: IndexState };
export const budgetKey = (board: PublicSource) =>
  board.provider === "Workday"
    ? board.slug.split(".")[0] + ".myworkdayjobs.com"
    : board.feed
      ? new URL(board.feed.url).hostname
      : board.provider;

export async function refreshSources(
  tasks: SourceTask[],
  save: (task: SourceTask, next: IndexState) => Promise<void>,
  read = readIndexPage,
  budgetMs = 420000,
) {
  const due = tasks.slice();
  const active = new Set<string>();
  const cooldown = new Map<string, FeedLimit>();
  const finish = Date.now() + budgetMs;
  async function worker() {
    while (due.length && Date.now() < finish) {
      const index = due.findIndex(({ board }) => !active.has(budgetKey(board)));
      if (index === -1) return;
      const [task] = due.splice(index, 1);
      const { board, state } = task;
      const host = budgetKey(board);
      active.add(host);
      try {
        let next: IndexState;
        try {
          const limit = cooldown.get(host);
          if (limit) throw limit;
          const page = await read(board, state.offset, state.etag);
          next = reconcilePage(board, state, page);
        } catch (error) {
          if (error instanceof FeedLimit) cooldown.set(host, error);
          next = reconcilePage(
            board,
            state,
            error instanceof Error ? error : new Error(),
          );
        }
        await save(task, next);
      } finally {
        active.delete(host);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, tasks.length) }, worker));
}
