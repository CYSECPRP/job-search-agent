import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { type PublicSource } from "../domain/public-sources.ts";
import { type IndexState } from "./index-state.ts";

export async function openIndex(root: string, url?: string) {
  if (url && url === process.env.JOB_AGENT_DATABASE_URL)
    throw new Error("Use a separate public index database.");
  if (!url && root !== "memory://")
    await mkdir(root, { recursive: true, mode: 0o700 });
  const pool = url
    ? new Pool({ connectionString: url, max: 4, connectionTimeoutMillis: 6000 })
    : undefined;
  const embedded = pool
    ? undefined
    : new PGlite(root === "memory://" ? root : join(root, "pg"));
  async function query<Row extends Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ) {
    return pool
      ? (await pool.query<Row>(sql, params)).rows
      : (await embedded!.query<Row>(sql, params)).rows;
  }
  await query(`CREATE TABLE IF NOT EXISTS rolelane_index (
    source text PRIMARY KEY, payload jsonb, due bigint NOT NULL DEFAULT 0,
    lease text, expires bigint NOT NULL DEFAULT 0, last_event text
  )`);
  return {
    async load() {
      const rows = await query<{ source: string; payload: IndexState }>(
        "SELECT source, payload FROM rolelane_index WHERE payload IS NOT NULL",
      );
      return new Map(rows.map((row) => [row.source, row.payload]));
    },
    async claim(key: string, now: number) {
      const id = randomUUID();
      const [row] = await query<{ payload: IndexState | null }>(
        `INSERT INTO rolelane_index(source,lease,expires) VALUES ($1,$2,$3)
        ON CONFLICT (source) DO UPDATE SET lease = EXCLUDED.lease, expires = EXCLUDED.expires
        WHERE rolelane_index.expires <= $4 AND rolelane_index.due <= $4 RETURNING payload`,
        [key, id, now + 90000, now],
      );
      if (!row) return;
      return {
        previous: row.payload,
        async publish(state: IndexState) {
          const next = Date.parse(state.feed.next!);
          const updated = await query(
            `UPDATE rolelane_index SET payload=$1::jsonb, due=$2, expires=0, lease=NULL
            WHERE source=$3 AND lease=$4 RETURNING source`,
            [JSON.stringify(state), next, key, id],
          );
          return updated.length === 1;
        },
      };
    },
    async notify(
      key: string,
      event: string,
      board: PublicSource,
      previous: IndexState,
      now: number,
    ) {
      const last = Date.parse(previous.feed.attempted ?? "");
      const earliest = Number.isFinite(last)
        ? last + (board.minutes ?? 1) * 60000
        : now;
      if (previous.failures) return false;
      const updated = await query(
        `UPDATE rolelane_index SET due=least(due,$1), last_event=$2
        WHERE source=$3 AND last_event IS DISTINCT FROM $2 AND expires <= $4 RETURNING source`,
        [Math.max(now, earliest), event, key, now],
      );
      return updated.length === 1;
    },
    async close() {
      if (pool) await pool.end();
      else await embedded!.close();
    },
  };
}

export type IndexStore = Awaited<ReturnType<typeof openIndex>>;
