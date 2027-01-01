import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { JobPost } from "./types.js";

export type RuleType =
  | "include"
  | "exclude"
  | "blacklist_repo"
  | "github_query"
  | "hn_query";

export interface FilterRules {
  include: string[];
  exclude: string[];
  blacklistRepos: string[];
  githubQueries: string[];
  hnQueries: string[];
}

const DEFAULT_LOOKBACK_DAYS = 14;

const DEFAULT_GITHUB_QUERIES = [
  "is:issue is:open label:bounty solidity",
  "is:issue is:open label:bounty typescript",
  'is:issue is:open "algora.io"',
  'is:issue is:open "app.opire.dev"',
];

const DEFAULT_HN_QUERIES = [
  "freelance",
  "solidity",
  "telegram bot",
  "typescript",
];

const DATA_DIR = path.resolve("data");
const DB_FILE = path.join(DATA_DIR, "radar.db");

const DEFAULT_SCAN_INTERVAL_MS = 300_000; // 5 minutes
const MIN_SCAN_INTERVAL_MS = 30_000; // Safety floor against API bans

const DEFAULT_INCLUDE_KEYWORDS = [
  "bot",
  "bots",
  "telegram",
  "discord",
  "polymarket",
  "solidity",
  "smart contract",
  "web3",
  "viem",
  "ethereum",
  "evm",
  "ponder",
  "mcp",
  "typescript",
  "node.js",
  "nodejs",
  "java",
  "automation",
  "scraper",
  "scraping",
  "indexer",
  "defi",
  "crypto",
  "api",
];

const DEFAULT_EXCLUDE_KEYWORDS = [
  "for hire",
  "offer",
  "bounty claim",
  "proposal",
  "demand",
  "bug bounty",
  "vulnerability",
  "seeking work",
  "bounty alert",
  "opportunityies",
  "literature",
  "amino acid",
  "nitroplast",
  "distinguish path",
  "dependency dashboard",
  "dependabot",
  "renovate",
  "unpaid",
  "equity only",
  "revenue share",
  "rev share",
  "solana",
  "rust",
  "flutter",
  "swift",
  "wordpress",
  "shopify",
  "graphic design",
  "video edit",
  "logo design",
  "beta tester",
];

const DEFAULT_BLACKLIST_REPOS = [
  "bountyscout",
  "conjecture-lab",
  "misakanet",
  "relayhop",
  "nofx",
  "dex223",
  "bounty-plaza",
  "markankamaransheogarat-sys",
];

mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_FILE);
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

  CREATE TABLE IF NOT EXISTS bot_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS filter_rules (
    rule_type TEXT NOT NULL,
    value TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (rule_type, value)
  );
`);

// Seed default settings and filter rules only if empty
function seedDefaults(): void {
  const now = new Date().toISOString();

  const insertSetting = db.prepare(
    "INSERT OR IGNORE INTO bot_settings (key, value, updated_at) VALUES (?, ?, ?)",
  );
  insertSetting.run("scan_interval_ms", String(DEFAULT_SCAN_INTERVAL_MS), now);
  insertSetting.run("github_lookback_days", String(DEFAULT_LOOKBACK_DAYS), now);

  // Repair the invalid legacy value ("github_lookback_days") on existing databases.
  const scanIntervalRow = db
    .prepare("SELECT value FROM bot_settings WHERE key = ? LIMIT 1")
    .get("scan_interval_ms") as { value: string } | undefined;
  const parsedScanInterval = Number(scanIntervalRow?.value);
  if (
    !Number.isFinite(parsedScanInterval) ||
    parsedScanInterval < MIN_SCAN_INTERVAL_MS
  ) {
    db.prepare(
      "UPDATE bot_settings SET value = ?, updated_at = ? WHERE key = 'scan_interval_ms'",
    ).run(String(DEFAULT_SCAN_INTERVAL_MS), now);
  }

  const lookbackRow = db
    .prepare("SELECT value FROM bot_settings WHERE key = ? LIMIT 1")
    .get("github_lookback_days") as { value: string } | undefined;
  const parsedLookback = Number(lookbackRow?.value);
  if (!Number.isFinite(parsedLookback) || parsedLookback < 1) {
    db.prepare(
      "UPDATE bot_settings SET value = ?, updated_at = ? WHERE key = 'github_lookback_days'",
    ).run(String(DEFAULT_LOOKBACK_DAYS), now);
  }

  const countRules = db
    .prepare("SELECT COUNT(*) AS total FROM filter_rules")
    .get() as { total: number } | undefined;

  if ((countRules?.total ?? 0) === 0) {
    const insertRule = db.prepare(
      "INSERT OR IGNORE INTO filter_rules (rule_type, value, created_at) VALUES (?, ?, ?)",
    );
    db.exec("BEGIN");
    try {
      for (const kw of DEFAULT_INCLUDE_KEYWORDS) {
        insertRule.run("include", kw, now);
      }
      for (const kw of DEFAULT_EXCLUDE_KEYWORDS) {
        insertRule.run("exclude", kw, now);
      }
      for (const repo of DEFAULT_BLACKLIST_REPOS) {
        insertRule.run("blacklist_repo", repo, now);
      }
      for (const query of DEFAULT_GITHUB_QUERIES) {
        insertRule.run("github_query", query, now);
      }
      for (const query of DEFAULT_HN_QUERIES) {
        insertRule.run("hn_query", query, now);
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}

seedDefaults();

const countStmt = db.prepare("SELECT COUNT(*) AS total FROM seen_jobs");
const existsStmt = db.prepare("SELECT 1 FROM seen_jobs WHERE id = ? LIMIT 1");
const insertStmt = db.prepare(`
  INSERT OR IGNORE INTO seen_jobs (
    id, source, title, url, keywords, created_at, notified_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?)
`);
const getSettingStmt = db.prepare(
  "SELECT value FROM bot_settings WHERE key = ? LIMIT 1",
);
const getRulesStmt = db.prepare(
  "SELECT rule_type, value FROM filter_rules",
);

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

export function getScanIntervalMs(): number {
  const row = getSettingStmt.get("scan_interval_ms") as
    | { value: string }
    | undefined;
  const parsed = Number(row?.value);
  if (!Number.isFinite(parsed) || parsed < MIN_SCAN_INTERVAL_MS) {
    return DEFAULT_SCAN_INTERVAL_MS;
  }
  return parsed;
}

export function getFilterRules(): FilterRules {
  const rows = getRulesStmt.all() as Array<{ rule_type: RuleType; value: string }>;
  const include: string[] = [];
  const exclude: string[] = [];
  const blacklistRepos: string[] = [];
  const githubQueries: string[] = [];
  const hnQueries: string[] = [];

  for (const row of rows) {
    if (row.rule_type === "include") include.push(row.value);
    else if (row.rule_type === "exclude") exclude.push(row.value);
    else if (row.rule_type === "blacklist_repo") blacklistRepos.push(row.value);
    else if (row.rule_type === "github_query") githubQueries.push(row.value);
    else if (row.rule_type === "hn_query") hnQueries.push(row.value);
  }

  return { include, exclude, blacklistRepos, githubQueries, hnQueries };
}

export function getGithubLookbackDays(): number {
  const row = getSettingStmt.get("github_lookback_days") as
    | { value: string }
    | undefined;
  const parsed = Number(row?.value);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return DEFAULT_LOOKBACK_DAYS;
  }
  return parsed;
}

export function closeStorage(): void {
  db.close();
}