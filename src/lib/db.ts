import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { SCHEMA_SQL } from "./schema";
import { DEFAULT_PLANS, SETTING_DESCRIPTIONS } from "./defaults";

export type Row = Record<string, any>;

const globalForDb = globalThis as unknown as { __pbDb?: DatabaseSync; __pbDbPath?: string };

export function dataDir(): string {
  const dir = process.env.DATA_DIR || path.join(process.cwd(), "data");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function mediaDir(): string {
  const dir = path.join(dataDir(), "media");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getDb(): DatabaseSync {
  if (globalForDb.__pbDb) return globalForDb.__pbDb;
  const file = path.join(dataDir(), "postbridge.db");
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA_SQL);
  seedSettings(db);
  globalForDb.__pbDb = db;
  globalForDb.__pbDbPath = file;
  return db;
}

function seedSettings(db: DatabaseSync) {
  const stmt = db.prepare(
    "INSERT OR IGNORE INTO platform_settings (key, value, description) VALUES (?, ?, ?)"
  );
  stmt.run("plan_free", JSON.stringify(DEFAULT_PLANS.free), SETTING_DESCRIPTIONS.plan_free);
  stmt.run("plan_pro", JSON.stringify(DEFAULT_PLANS.pro), SETTING_DESCRIPTIONS.plan_pro);
}

export function all<T = Row>(sql: string, params: unknown[] = []): T[] {
  return getDb().prepare(sql).all(...(params as any[])) as T[];
}

export function get<T = Row>(sql: string, params: unknown[] = []): T | undefined {
  return getDb().prepare(sql).get(...(params as any[])) as T | undefined;
}

export function run(sql: string, params: unknown[] = []): { changes: number; lastInsertRowid: number | bigint } {
  const res = getDb().prepare(sql).run(...(params as any[]));
  return { changes: Number(res.changes), lastInsertRowid: res.lastInsertRowid };
}

let txDepth = 0;
let savepointSeq = 0;

/**
 * Runs fn inside a transaction. Nested calls (helper functions that each want
 * atomicity) use SQLite savepoints so they can be composed safely.
 */
export function transaction<T>(fn: () => T): T {
  const db = getDb();
  if (txDepth > 0) {
    const sp = `pb_sp_${++savepointSeq}`;
    db.exec(`SAVEPOINT ${sp}`);
    txDepth++;
    try {
      const out = fn();
      db.exec(`RELEASE ${sp}`);
      return out;
    } catch (e) {
      db.exec(`ROLLBACK TO ${sp}`);
      db.exec(`RELEASE ${sp}`);
      throw e;
    } finally {
      txDepth--;
    }
  }
  db.exec("BEGIN IMMEDIATE");
  txDepth++;
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  } finally {
    txDepth--;
  }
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
