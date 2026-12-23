import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { gzipSync } from "node:zlib";
import { z } from "zod";
import { publicSite } from "../../extension/form.js";
import {
  feedSchema,
  validOpening,
  type Opening,
  type PublicFeed,
} from "../domain/public-jobs.ts";
import { sourceFor } from "../domain/public-sources.ts";
import { Problem } from "../domain/workspace.ts";
import { indexDetail } from "./public-index.ts";
import { startScheduler, type Scheduler } from "../worker/public-index.ts";

const publicOrigin = new URL(publicSite).origin;
const eventKeys = z.record(z.string(), z.string().min(32));

function validEvent(
  request: IncomingMessage,
  keys: Record<string, string>,
  key: string,
  event: string,
) {
  const secret = Object.hasOwn(keys, key) ? keys[key] : undefined;
  const timestamp = String(request.headers["x-rolelane-time"] ?? "");
  const signature = String(request.headers["x-rolelane-signature"] ?? "");
  if (
    !secret ||
    !/^[a-zA-Z0-9_-]{8,96}$/.test(event) ||
    !/^\d{10}$/.test(timestamp) ||
    !/^[a-f0-9]{64}$/.test(signature)
  )
    return false;
  if (Math.abs(Date.now() - Number(timestamp) * 1000) > 300000) return false;
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}\n${key}\n${event}`)
    .digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

export function publicFeedServer(
  scheduler: Scheduler,
  options: {
    local?: boolean;
    keys?: Record<string, string>;
    detail?: typeof indexDetail;
  } = {},
) {
  const epoch = randomUUID();
  let sequence = 0;
  const changes = new Map<string, { version: number; feed: PublicFeed }>();
  const records = new Map<string, Opening>();
  const checking = new Map<string, ReturnType<typeof indexDetail>>();
  const lastLookup = new Map<string, number>();
  const keys = eventKeys.parse(options.keys ?? {});

  function publish(key: string, state: { feed: PublicFeed }) {
    const feed = feedSchema.parse(state.feed);
    if (feed.slug !== key || !scheduler.sources.has(key)) return;
    feed.jobs = feed.jobs.filter(
      (job) =>
        validOpening(job) &&
        (job.origin?.board ?? job.key.split("-")[0]) === key,
    );
    for (const job of changes.get(key)?.feed.jobs ?? [])
      records.delete(job.key);
    for (const job of feed.jobs)
      if (job.origin && !job.unconfirmed) records.set(job.key, job);
    changes.set(key, { version: ++sequence, feed });
  }
  for (const [key, state] of scheduler.states) publish(key, state);
  scheduler.updates.add(publish);

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url ?? "/", "http://localhost");
    const origin = request.headers.origin;
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Vary", "Origin, Accept-Encoding");
    function send(status: number, value?: unknown) {
      response.statusCode = status;
      if (value === undefined) return response.end();
      const data = JSON.stringify(value);
      response.setHeader("Content-Type", "application/json; charset=utf-8");
      if (
        data.length > 1500 &&
        /\bgzip\b/.test(request.headers["accept-encoding"] ?? "")
      ) {
        response.setHeader("Content-Encoding", "gzip");
        return response.end(gzipSync(data, { level: 2 }));
      }
      return response.end(data);
    }
    if (request.method === "POST" && url.pathname === "/v1/notify") {
      const source = String(request.headers["x-rolelane-source"] ?? "");
      const event = String(request.headers["x-rolelane-event"] ?? "");
      if (!validEvent(request, keys, source, event)) return send(403);
      if (await scheduler.notify(source, event))
        void scheduler.tick().catch(() => console.warn("Check deferred"));
      return send(202);
    }
    if (request.method !== "GET") return send(405);
    if (origin) {
      if (
        origin !== publicOrigin &&
        !(options.local && origin === "http://127.0.0.1:3010")
      )
        return send(403);
      response.setHeader("Access-Control-Allow-Origin", origin);
    }
    if (url.pathname === "/health")
      return send(200, { sources: changes.size, revision: sequence });
    if (url.pathname === "/v1/feeds") {
      const cursor = url.searchParams.get("after") ?? "";
      const [session, raw] = cursor.split(":");
      const reset =
        session !== epoch || !/^\d+$/.test(raw) || Number(raw) > sequence;
      const after = reset ? 0 : Number(raw);
      if (!reset && after === sequence) return send(204);
      const available = [...changes.values()]
        .filter((row) => row.version > after)
        .sort((left, right) => left.version - right.version);
      const feeds: PublicFeed[] = [];
      let latest = after;
      let size = 0;
      for (const row of available) {
        if (
          feeds.length &&
          (size + row.feed.jobs.length > 1800 || feeds.length >= 60)
        )
          break;
        feeds.push(row.feed);
        size += row.feed.jobs.length;
        latest = row.version;
      }
      return send(200, {
        reset,
        feeds,
        cursor: `${epoch}:${latest}`,
        more: feeds.length < available.length,
      });
    }
    const id = url.pathname.match(/^\/v1\/jobs\/(index-\d{1,39})$/)?.[1];
    const job = id ? records.get(id) : undefined;
    const source = sourceFor(job?.origin?.board);
    if (
      !job ||
      !source ||
      !job.origin ||
      (job.deadline && job.deadline < new Date().toISOString().slice(0, 10))
    )
      return send(404);
    const feed = changes.get(job.origin.board)?.feed;
    if (feed?.status === "unavailable") return send(503);
    let pending = checking.get(job.key);
    if (!pending) {
      const last = lastLookup.get(job.origin.board) ?? 0;
      if (checking.size >= 8 || Date.now() - last < 750) return send(429);
      lastLookup.set(job.origin.board, Date.now());
      pending = (options.detail ?? indexDetail)(source, job).finally(() =>
        checking.delete(job.key),
      );
      checking.set(job.key, pending);
    }
    const detail = await pending;
    if (
      !detail ||
      !records.has(job.key) ||
      detail.job.key !== job.key ||
      detail.job.url !== job.url ||
      !validOpening(detail.job)
    )
      return send(410);
    return send(200, { job: detail.job, description: detail.description });
  }
  const server = createServer((request, response) => {
    void handle(request, response).catch((error) => {
      if (!response.headersSent)
        response.writeHead(
          error instanceof Problem && error.status === 410 ? 410 : 503,
        );
      response.end();
    });
  });
  server.on("close", () => scheduler.updates.delete(publish));
  return server;
}

if (import.meta.main) {
  const local = process.env.ROLELANE_INDEX_LISTEN !== "public";
  const scheduler = await startScheduler();
  const server = publicFeedServer(scheduler, {
    local,
    keys: JSON.parse(process.env.ROLELANE_INDEX_EVENTS || "{}"),
  });
  server.listen(3011, local ? "127.0.0.1" : "0.0.0.0", () =>
    console.log("Rolelane public job index listening on port 3011"),
  );
}
