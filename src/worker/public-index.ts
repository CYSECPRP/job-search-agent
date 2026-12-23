import { join } from "node:path";
import { writeFile, mkdir, readFile } from "node:fs/promises";
import {
  sourceKey,
  registeredSource,
  registerSource,
  type PublicSource,
} from "../domain/public-sources.ts";
import { feedKey, indexBoards, readIndexPage } from "../server/public-index.ts";
import {
  budgetKey,
  initialState,
  reconcilePage,
  refreshSources,
  visibleJobs,
  type IndexState,
} from "../server/index-state.ts";
import { openIndex, type IndexStore } from "../server/index-store.ts";
import {
  directoryChanges,
  reviewedBoards,
  syncDirectory,
} from "../server/employer-directory.ts";

export async function createScheduler(store: IndexStore, boards = indexBoards) {
  const saved = await store.load();
  const sources = new Map(boards.map((board) => [feedKey(board), board]));
  const states = new Map(
    boards.map((board) => [
      feedKey(board),
      saved.get(feedKey(board)) ?? initialState(board),
    ]),
  );
  const busy = new Set<string>();
  const limits = new Map<string, number>();
  const retired = new Set<string>();
  const due = new Map(
    [...states].map(([key, state]) => [
      key,
      state.feed.next ? Date.parse(state.feed.next) : 0,
    ]),
  );
  const updates = new Set<(key: string, state: IndexState) => void>();
  function publish(key: string, state: IndexState) {
    states.set(key, state);
    for (const update of updates) update(key, state);
  }
  function enroll(approved: PublicSource[]) {
    for (const board of approved) {
      const key = feedKey(board);
      if (sources.has(key) || retired.has(key)) continue;
      const registration = registeredSource.parse({
        provider: board.provider,
        slug: board.slug,
        name: board.name,
      });
      if (!registerSource(registration)) continue;
      sources.set(key, board);
      const state = saved.get(key) ?? initialState(board);
      state.feed.registration = registration;
      due.set(key, state.feed.next ? Date.parse(state.feed.next) : 0);
      publish(key, state);
    }
  }
  function restrict(keys: string[]) {
    const blocked = new Set(keys.map((key) => key.toLowerCase()));
    for (const [key, board] of sources) {
      if (blocked.has(sourceKey(board).toLowerCase()) && !retired.has(key)) {
        retired.add(key);
        const state = initialState(board);
        state.feed.registration = states.get(key)?.feed.registration;
        state.feed.status = "unavailable";
        publish(key, state);
      }
    }
  }
  async function run(
    board: PublicSource,
    now: number,
    read: typeof readIndexPage,
  ) {
    const host = budgetKey(board);
    const key = feedKey(board);
    busy.add(host);
    try {
      const lease = await store.claim(key, now);
      if (!lease) {
        due.set(key, now + 15000);
        return;
      }
      const previous = lease.previous ?? states.get(key)!;
      previous.feed.registration = states.get(key)?.feed.registration;
      let next: IndexState;
      try {
        const page = await read(board, previous.offset, previous.etag);
        next = reconcilePage(board, previous, page);
      } catch (error) {
        next = reconcilePage(
          board,
          previous,
          error instanceof Error ? error : new Error(),
        );
        if (error instanceof Error && "after" in error)
          limits.set(host, Date.parse(next.feed.next!));
      }
      if (await lease.publish(next)) {
        due.set(key, Date.parse(next.feed.next!));
        if (!retired.has(key)) publish(key, next);
      }
    } finally {
      busy.delete(host);
    }
  }
  async function tick(now = Date.now(), read = readIndexPage) {
    const work: Promise<void>[] = [];
    for (const [key, time] of [...due].sort(
      (left, right) => left[1] - right[1],
    )) {
      if (time > now || busy.size >= 6) break;
      const board = sources.get(key)!;
      const host = budgetKey(board);
      if (retired.has(key) || busy.has(host) || (limits.get(host) ?? 0) > now)
        continue;
      work.push(run(board, now, read));
    }
    await Promise.all(work);
  }
  async function notify(key: string, event: string, now = Date.now()) {
    const board = sources.get(key);
    const state = states.get(key);
    if (!board || !state || retired.has(key) || busy.has(budgetKey(board)))
      return false;
    const accepted = await store.notify(key, event, board, state, now);
    if (accepted) due.set(key, now);
    return accepted;
  }
  return { states, tick, updates, notify, restrict, sources, enroll };
}

export type Scheduler = Awaited<ReturnType<typeof createScheduler>>;

export async function snapshot(
  boards: PublicSource[],
  previous: Map<string, IndexState>,
  read = readIndexPage,
) {
  const tasks = boards.map((board) => ({
    board,
    state: previous.get(feedKey(board)) ?? initialState(board),
  }));
  const results = new Map(
    tasks.map(({ board, state }) => [feedKey(board), state]),
  );
  const due = tasks.filter(
    ({ state }) =>
      !state.feed.next || Date.parse(state.feed.next) <= Date.now(),
  );
  await refreshSources(
    due,
    async ({ board }, state) => {
      results.set(feedKey(board), state);
    },
    read,
  );
  return results;
}

const root = join(process.cwd(), ".private", "index");
export async function startScheduler() {
  const store = await openIndex(root, process.env.ROLELANE_INDEX_DATABASE_URL);
  const scheduler = await createScheduler(store);
  const approvals: unknown = JSON.parse(
    process.env.ROLELANE_INDEX_APPROVED ?? "[]",
  );
  function applyDirectory(
    directory: Awaited<ReturnType<typeof syncDirectory>>,
  ) {
    const { candidates, retired } = directoryChanges(directory);
    scheduler.restrict(retired);
    scheduler.enroll(reviewedBoards(directory, approvals));
    console.log("Public employer candidates for review:", candidates.length);
  }
  async function sync() {
    const directory = await syncDirectory(root);
    applyDirectory(directory);
  }
  if (process.env.ROLELANE_INDEX_DIRECTORY === "1") {
    const cached = await readFile(join(root, "employers.json"), "utf8").catch(
      () => "",
    );
    if (cached) applyDirectory(JSON.parse(cached));
    const refresh = () =>
      sync().catch(() =>
        console.warn("Registry update unavailable; keeping known sources"),
      );
    void refresh();
    setInterval(refresh, 86400000);
  }
  const tick = () =>
    scheduler
      .tick()
      .catch(() => console.warn("Index store unavailable; retrying"));
  void tick();
  setInterval(tick, 2000);
  return scheduler;
}

if (import.meta.main) {
  const store = await openIndex(root, process.env.ROLELANE_INDEX_DATABASE_URL);
  try {
    const previous = await store.load();
    const results = await snapshot(indexBoards, previous);
    for (const [key, state] of results) {
      if (previous.get(key) === state || !state.feed.next) continue;
      const lease = await store.claim(key, Date.now());
      if (lease) await lease.publish(state);
    }
    const feeds = [...results.values()].map((state) => state.feed);
    const jobs = visibleJobs(feeds);
    await mkdir("dist", { recursive: true });
    await writeFile(
      "dist/index-report.json",
      JSON.stringify(
        feeds.map(({ jobs, ...feed }) => ({
          ...feed,
          count: jobs.length,
          indiaTech: jobs.filter((job) => job.india && job.family).length,
        })),
      ),
    );
    console.log({
      configured: feeds.length,
      checked: feeds.filter((feed) => feed.checked).length,
      hiring: new Set(
        jobs.filter((job) => job.india && job.family).map((job) => job.company),
      ).size,
      indiaTech: jobs.filter((job) => job.india && job.family).length,
    });
  } finally {
    await store.close();
  }
}
