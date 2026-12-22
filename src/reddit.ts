import type { JobPost } from "./types.js";

interface RedditListingResponse {
  data?: {
    children?: Array<{
      data?: {
        id: string;
        title: string;
        selftext?: string;
        permalink: string;
        created_utc: number;
      };
    }>;
  };
}

const SUBREDDITS = ["forhire", "freelance_forhire", "slavelabour", "ethdev"];
const USER_AGENT = "linux:job-radar-bot:v1.0.0 (by /u/SearchFew5669)";

export async function fetchRedditSubreddit(
  subreddit: string,
): Promise<JobPost[]> {
  const url = `https://www.reddit.com/r/${subreddit}/new.json?limit=25`;
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`Reddit r/${subreddit} error: ${response.status}`);
  }

  const json = (await response.json()) as RedditListingResponse;
  const children = json.data?.children ?? [];

  return children
    .map((item) => item.data)
    .filter((d): d is NonNullable<typeof d> => Boolean(d))
    .map((d) => ({
      id: `reddit:${d.id}`,
      source: `r/${subreddit}`,
      title: d.title,
      body: d.selftext ?? "",
      url: `https://old.reddit.com${d.permalink}`,
      createdAt: new Date(d.created_utc * 1000),
    }));
}

export async function fetchAllRedditJobs(): Promise<JobPost[]> {
  const allPosts: JobPost[] = [];

  for (const sub of SUBREDDITS) {
    try {
      const posts = await fetchRedditSubreddit(sub);
      allPosts.push(...posts);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`Failed to fetch r/${sub}:`, msg);
    }
  }

  return allPosts;
}