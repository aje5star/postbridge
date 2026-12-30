import { getCloudflareContext } from "@opennextjs/cloudflare";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { SCHEMA_SQL } from "./schema";
import { DEFAULT_PLANS, SETTING_DESCRIPTIONS } from "./defaults";

export type Row = Record<string, any>;

/* ------------------------------------------------------------------ */
/* Types for the Cloudflare bindings (no worker-types package needed)  */
/* ------------------------------------------------------------------ */
type D1Prepared = {
  bind(...values: unknown[]): D1Prepared;
  all<T = Row>(): Promise<{ results?: T[] }>;
  run(): Promise<{ meta?: { changes?: number; last_row_id?: number } }>;
};

type D1Like = {
  prepare(sql: string): D1Prepared;
  batch<T = unknown>(statements: D1Prepared[]): Promise<T[]>;
};

export type R2Like = {
  put(key: string, value: ArrayBuffer | ArrayBufferView | string | Blob, options?: Record<string, unknown>): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  delete(key: string | string[]): Promise<void>;
  list(options?: { prefix?: string; limit?: number }): Promise<{ objects: { key: string }[] }>;
};

type Bindings = { DB?: D1Like; FILES?: R2Like };

/**
 * Cloudflare bindings when the code runs on Workers (D1 database `DB`, R2 bucket `FILES`).
 * Returns null in plain Node (next dev/start, scripts, acceptance tests), where the app
 * falls back to SQLite + local media files. In production on Sites these bindings always exist.
 */
export function cloudBindings(): Bindings | null {
  try {
    const ctx = getCloudflareContext();
    return ((ctx as any)?.env as Bindings) ?? null;
  } catch {
    return null;
  }
}

export function filesBucket(): R2Like | null {
  return cloudBindings()?.FILES ?? null;
}

export function isCloudRuntime(): boolean {
  return cloudBindings() !== null;
}

/* ------------------------------------------------------------------ */
/* Paths (used by the Node fallback and by the mail outbox)            */
/* ------------------------------------------------------------------ */
export function dataDir(): string {
  return process.env.DATA_DIR || path.join(process.cwd(), "data");
}

export function mediaDir(): string {
  return path.join(dataDir(), "media");
}

/* ------------------------------------------------------------------ */
/* Node fallback: node:sqlite on data/postbridge.db                    */
/* ------------------------------------------------------------------ */
const g = globalThis as any;
let nodeDbPromise: Promise<DatabaseSync | null> | null = null;

async function nodeDb(): Promise<DatabaseSync | null> {
  if (!nodeDbPromise) {
    nodeDbPromise = (async () => {
      try {
        // Build the specifier at runtime so the Workers bundle never resolves node:sqlite
        // (it is only a stub on Workers and this code never runs there).
        const specifier = "node:" + "sqlite";
        const sqlite = (await import(/* webpackIgnore: true */ specifier)) as typeof import("node:sqlite");
        const fs = await import("node:fs");
        let file = process.env.LOCAL_SQLITE_FILE;
        if (!file) {
          const dir = process.env.DATA_DIR || path.join(process.cwd(), "data");
          fs.mkdirSync(dir, { recursive: true });
          file = path.join(dir, "postbridge.db");
        }
        const db = new sqlite.DatabaseSync(file);
        db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
        db.exec(SCHEMA_SQL);
        migrateNode(db);
        seedNode(db);
        return db;
      } catch (e) {
        nodeDbPromise = null;
        throw e;
      }
    })();
  }
  return nodeDbPromise;
}

function migrateNode(db: DatabaseSync) {
  const cols = db.prepare("PRAGMA table_info(users)").all() as { name: string }[];
  if (!cols.some((c) => c.name === "terms_accepted_at")) {
    db.exec("ALTER TABLE users ADD COLUMN terms_accepted_at TEXT");
  }
}

function seedNode(db: DatabaseSync) {
  const stmt = db.prepare("INSERT OR IGNORE INTO platform_settings (key, value, description) VALUES (?, ?, ?)");
  stmt.run("plan_free", JSON.stringify(DEFAULT_PLANS.free), SETTING_DESCRIPTIONS.plan_free);
  stmt.run("plan_pro", JSON.stringify(DEFAULT_PLANS.pro), SETTING_DESCRIPTIONS.plan_pro);
}

/* ------------------------------------------------------------------ */
/* Cloud path: D1                                                      */
/* ------------------------------------------------------------------ */
const d1Inits = new WeakMap<object, Promise<void>>();

async function ensureD1(db: D1Like): Promise<void> {
  let init = d1Inits.get(db as object);
  if (!init) {
    init = initD1(db).catch((e) => {
      d1Inits.delete(db as object);
      throw e;
    });
    d1Inits.set(db as object, init);
  }
  await init;
}

async function initD1(db: D1Like) {
  const probe = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'platform_settings'").all();
  if (!probe.results?.length) {
    const statements = splitSql(SCHEMA_SQL).map((sql) => db.prepare(sql));
    await db.batch(statements);
  }
  const cols = await db.prepare("PRAGMA table_info(users)").all<{ name: string }>();
  if (!(cols.results ?? []).some((c) => c.name === "terms_accepted_at")) {
    await db.prepare("ALTER TABLE users ADD COLUMN terms_accepted_at TEXT").run();
  }
  const ins = db.prepare("INSERT OR IGNORE INTO platform_settings (key, value, description) VALUES (?, ?, ?)");
  await db.batch([
    ins.bind("plan_free", JSON.stringify(DEFAULT_PLANS.free), SETTING_DESCRIPTIONS.plan_free),
    ins.bind("plan_pro", JSON.stringify(DEFAULT_PLANS.pro), SETTING_DESCRIPTIONS.plan_pro),
  ]);
}

/** Splits the schema into single statements (D1 batch takes one statement per prepared query). */
function splitSql(sql: string): string[] {
  const out: string[] = [];
  let current = "";
  let inString = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      current += ch;
      if (inString && sql[i + 1] === "'") {
        current += sql[++i];
      } else {
        inString = !inString;
      }
      continue;
    }
    if (ch === ";" && !inString) {
      const stmt = current.trim();
      if (stmt) out.push(stmt);
      current = "";
      continue;
    }
    current += ch;
  }
  const tail = current.trim();
  if (tail) out.push(tail);
  return out.filter((s) => !/^PRAGMA\b/i.test(s));
}

function bindable(params: unknown[]): any[] {
  return params.map((p) => (p === undefined ? null : typeof p === "boolean" ? (p ? 1 : 0) : p));
}

/* ------------------------------------------------------------------ */
/* Public async data-access API                                        */
/* ------------------------------------------------------------------ */

/** Makes sure the schema and seed rows exist. Safe to call at any time. */
export async function ensureDb(): Promise<void> {
  const env = cloudBindings();
  if (env) {
    if (!env.DB) throw new Error("The D1 binding DB is not configured for this site.");
    await ensureD1(env.DB);
    return;
  }
  const db = await nodeDb();
  if (!db) throw new Error("No database is available (no D1 binding and no local SQLite).");
}

export async function all<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  const env = cloudBindings();
  if (env) {
    if (!env.DB) throw new Error("The D1 binding DB is not configured for this site.");
    await ensureD1(env.DB);
    const res = await env.DB.prepare(sql).bind(...bindable(params)).all<T>();
    return res.results ?? [];
  }
  const db = await nodeDb();
  if (!db) throw new Error("No database is available.");
  return db.prepare(sql).all(...(bindable(params) as any[])) as T[];
}

export async function get<T = Row>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  const rows = await all<T>(sql, params);
  return rows[0];
}

export async function run(sql: string, params: unknown[] = []): Promise<{ changes: number; lastInsertRowid: number }> {
  const env = cloudBindings();
  if (env) {
    if (!env.DB) throw new Error("The D1 binding DB is not configured for this site.");
    await ensureD1(env.DB);
    const res = await env.DB.prepare(sql).bind(...bindable(params)).run();
    return { changes: Number(res.meta?.changes ?? 0), lastInsertRowid: Number(res.meta?.last_row_id ?? 0) };
  }
  const db = await nodeDb();
  if (!db) throw new Error("No database is available.");
  const res = db.prepare(sql).run(...(bindable(params) as any[]));
  return { changes: Number(res.changes), lastInsertRowid: Number(res.lastInsertRowid) };
}

export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}
