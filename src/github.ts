import "dotenv/config";
import type { JobPost } from "./types.js";

interface GitHubIssueItem {
  id: number;
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  created_at: string;
  comments: number;
  assignee: unknown | null;
  repository_url: string;
  pull_request?: unknown;
}

interface GitHubSearchResponse {
  total_count: number;
  items: GitHubIssueItem[];
}

const GITHUB_SEARCH_URL = "https://api.github.com/search/issues";

async function searchGitHubIssues(
  query: string,
  blacklistRepos: string[],
): Promise<JobPost[]> {
  const url = `${GITHUB_SEARCH_URL}?q=${encodeURIComponent(query)}&sort=created&order=desc&per_page=20`;
  const headers: Record<string, string> = {
    "User-Agent": "job-radar-bot",
    Accept: "application/vnd.github+json",
  };

  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(
      `GitHub API error: ${response.status} ${response.statusText}`,
    );
  }

  const data = (await response.json()) as GitHubSearchResponse;

  return data.items
    .filter((item) => {
      const repoLower = item.repository_url.toLowerCase();
      const isBlacklisted = blacklistRepos.some((bad) =>
        repoLower.includes(bad.toLowerCase()),
      );

      return (
        !item.pull_request &&
        item.assignee === null &&
        item.comments <= 4 &&
        !isBlacklisted
      );
    })
    .map((item) => {
      const repo = item.repository_url.replace(
        "https://api.github.com/repos/",
        "",
      );
      return {
        id: `github:${item.id}`,
        source: `GitHub (${repo})`,
        title: item.title,
        body: item.body ?? "",
        url: item.html_url,
        createdAt: new Date(item.created_at),
      };
    });
}

export async function fetchGitHubBounties(
  blacklistRepos: string[],
): Promise<JobPost[]> {
  const sinceDate = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const queries = [
    `is:issue is:open label:bounty created:>=${sinceDate}`,
    `is:issue is:open "algora.io" created:>=${sinceDate}`,
    `is:issue is:open "app.opire.dev" created:>=${sinceDate}`,
  ];

  const byId = new Map<string, JobPost>();

  for (const q of queries) {
    try {
      const items = await searchGitHubIssues(q, blacklistRepos);
      for (const item of items) {
        byId.set(item.id, item);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn("GitHub search failed:", msg);
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
}
