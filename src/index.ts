import dns from "node:dns";
import net from "node:net";

dns.setDefaultResultOrder("ipv4first");
net.setDefaultAutoSelectFamily(false);

import { filterJobPost } from "./filter.js";
import { fetchGitHubBounties } from "./github.js";
import { fetchHackerNewsJobs } from "./hackernews.js";
import {
  closeStorage,
  countSeenJobs,
  hasSeenJob,
  saveSeenJob,
} from "./storage.js";
import {
  escapeHtml,
  isTelegramConfigured,
  sendTelegramAlert,
} from "./telegram.js";

const SCAN_INTERVAL_MS = 5 * 60_000; // Check every 5 minutes
const MAX_FIRST_RUN_ALERTS = 10;

async function runRadarCycle(): Promise<void> {
  const isFirstRun = countSeenJobs() === 0;
  const [ghPosts, hnPosts] = await Promise.all([
    fetchGitHubBounties(),
    fetchHackerNewsJobs(),
  ]);
  const posts = [...ghPosts, ...hnPosts].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
  const matched = posts
    .map(filterJobPost)
    .filter((p): p is NonNullable<typeof p> => p !== null);

  const freshJobs = matched.filter((job) => !hasSeenJob(job.id));
  console.log(
    `[${new Date().toLocaleTimeString("en-GB")}] Scanned: ${posts.length} | Matched: ${matched.length} | New: ${freshJobs.length}`,
  );

  let sentCount = 0;

  for (const job of freshJobs) {
    saveSeenJob(job);

    // On first run, cap Telegram notifications so we don't flood the chat
    if (isFirstRun && sentCount >= MAX_FIRST_RUN_ALERTS) {
      continue;
    }

    const keywords = job.matchedKeywords?.join(", ") ?? "";
    const message =
      `<b>🎯 New Task Match</b>\n` +
      `<b>Source:</b> ${escapeHtml(job.source)}\n` +
      `<b>Title:</b> ${escapeHtml(job.title)}\n` +
      `<b>Keywords:</b> <code>${escapeHtml(keywords)}</code>\n` +
      `<b>Link:</b> ${escapeHtml(job.url)}`;

    console.log(` -> [${job.source}] ${job.title} (${keywords})`);
    await sendTelegramAlert(message, job.url);
    sentCount++;
  }
}

async function main() {
  let isRunning = false;

  console.log(
    `Job Radar started. Telegram alerts: ${isTelegramConfigured() ? "ENABLED" : "DISABLED"}`,
  );
  await sendTelegramAlert("🟢 <b>Job Radar Bot started</b>");

  const safeRun = async () => {
    if (isRunning) return;
    isRunning = true;
    try {
      await runRadarCycle();
    } catch (error) {
      console.error("Radar cycle error:", error);
    } finally {
      isRunning = false;
    }
  };

  await safeRun();
  const timer = setInterval(safeRun, SCAN_INTERVAL_MS);

  const shutdown = () => {
    console.log("\nShutting down Job Radar...");
    clearInterval(timer);
    closeStorage();
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch(console.error);
