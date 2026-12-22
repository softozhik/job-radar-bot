import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { JobPost } from "./types.js";

const DATA_DIR = path.resolve("data");
const DB_FILE = path.join(DATA_DIR, "radar.db");

mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_FILE);

// Enable WAL mode for better reliability and read/write performance
db.exec("PRAGMA journal_mode = WAL;");

db.exec(`
  CREATE TABLE IF NOT EXISTS seen_jobs (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    keywords TEXT NOT NULL,
    created_at TEXT NOT NULL,
    notified_at TEXT NOT NULL
  );
`);

const countStmt = db.prepare("SELECT COUNT(*) AS total FROM seen_jobs");
const existsStmt = db.prepare("SELECT 1 FROM seen_jobs WHERE id = ? LIMIT 1");
const insertStmt = db.prepare(`
  INSERT OR IGNORE INTO seen_jobs (
    id, source, title, url, keywords, created_at, notified_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?)
`);

export function countSeenJobs(): number {
  const row = countStmt.get() as { total: number } | undefined;
  return row?.total ?? 0;
}

export function hasSeenJob(id: string): boolean {
  return Boolean(existsStmt.get(id));
}

export function saveSeenJob(job: JobPost): void {
  const keywords = job.matchedKeywords?.join(", ") ?? "";
  insertStmt.run(
    job.id,
    job.source,
    job.title,
    job.url,
    keywords,
    job.createdAt.toISOString(),
    new Date().toISOString(),
  );
}

export function closeStorage(): void {
  db.close();
}