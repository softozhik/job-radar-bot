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
  getFilterRules,
  getScanIntervalMs,
  getGithubLookbackDays,
} from "./storage.js";
import {
  escapeHtml,
  isTelegramConfigured,
  sendTelegramAlert,
} from "./telegram.js";

const MAX_FIRST_RUN_ALERTS = 10;

async function runRadarCycle(): Promise<void> {
  const rules = getFilterRules();
  const lookbackDays = getGithubLookbackDays();
  const isFirstRun = countSeenJobs() === 0;

  const [ghPosts, hnPosts] = await Promise.all([
    fetchGitHubBounties(
      rules.githubQueries,
      rules.blacklistRepos,
      lookbackDays,
    ),
    fetchHackerNewsJobs(rules.hnQueries),
  ]);

  const posts = [...ghPosts, ...hnPosts].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );

  const matched = posts
    .map((post) => filterJobPost(post, rules))
    .filter((p): p is NonNullable<typeof p> => p !== null);

  const freshJobs = matched.filter((job) => !hasSeenJob(job.id));
  console.log(
    `[${new Date().toLocaleTimeString("en-GB")}] Scanned: ${posts.length} | Matched: ${matched.length} | New: ${freshJobs.length}`,
  );

  let sentCount = 0;

  for (const job of freshJobs) {
    if (isFirstRun && sentCount >= MAX_FIRST_RUN_ALERTS) {
      saveSeenJob(job);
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
    const sent = await sendTelegramAlert(message, job.url);
    if (sent || !isTelegramConfigured()) {
      saveSeenJob(job);
      sentCount++;
    }
    await new Promise((r) => setTimeout(r, 300)); // Avoid hitting Telegram rate limits
  }
}

async function main() {
  console.log(
    `Job Radar started. Telegram alerts: ${isTelegramConfigured() ? "ENABLED" : "DISABLED"}`,
  );
  await sendTelegramAlert("🟢 <b>Job Radar Bot started</b>");

  let timer: ReturnType<typeof setTimeout> | undefined;
  let isShuttingDown = false;

  const scheduleNext = async () => {
    if (isShuttingDown) return;

    try {
      await runRadarCycle();
    } catch (error) {
      console.error("Radar cycle error:", error);
    }

    if (!isShuttingDown) {
      const nextIntervalMs = getScanIntervalMs();
      console.log(`Next scan in ${Math.round(nextIntervalMs / 1000)}s`);
      timer = setTimeout(() => {
        void scheduleNext();
      }, nextIntervalMs);
    }
  };

  void scheduleNext();

  const shutdown = () => {
    console.log("\nShutting down Job Radar...");
    isShuttingDown = true;
    if (timer) clearTimeout(timer);
    closeStorage();
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch(console.error);
