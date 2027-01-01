import type { JobPost } from "./types.js";

interface HnHit {
  objectID: string;
  author?: string;
  story_title?: string;
  comment_text?: string;
  created_at_i?: number;
}

interface HnSearchResponse {
  hits: HnHit[];
}

const HN_SEARCH_URL = "https://hn.algolia.com/api/v1/search_by_date";

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replace(/\s+/g, " ")
    .trim();
}

export async function fetchHackerNewsJobs(queries: string[]): Promise<JobPost[]> {
  const sinceSec = Math.floor(Date.now() / 1000) - 21 * 24 * 60 * 60; // Last 21 days
  const byId = new Map<string, JobPost>();

  const fetchQuery = async (q: string): Promise<JobPost[]> => {
    try {
      const url =
        `${HN_SEARCH_URL}?query=${encodeURIComponent(q)}` +
        `&tags=comment&numericFilters=created_at_i>${sinceSec}&hitsPerPage=25`;

      const response = await fetch(url, {
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) return [];

      const data = (await response.json()) as HnSearchResponse;
      const jobs: JobPost[] = [];

      for (const hit of data.hits) {
        const story = (hit.story_title ?? "").toLowerCase();
        // Keep only actual hiring / freelancer threads
        if (!story.includes("hiring") && !story.includes("freelancer")) {
          continue;
        }

        const cleanBody = stripHtml(hit.comment_text ?? "");
        const firstLine =
          cleanBody.slice(0, 90) + (cleanBody.length > 90 ? "..." : "");

        jobs.push({
          id: `hn:${hit.objectID}`,
          source: "Hacker News",
          title: `${hit.story_title ?? "HN Hiring"} — ${firstLine}`,
          body: cleanBody,
          url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
          createdAt: new Date((hit.created_at_i ?? 0) * 1000),
        });
      }

      return jobs;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`HN search failed for "${q}":`, msg);
      return [];
    }
  };

  const batches = await Promise.all(queries.map(fetchQuery));
  for (const batch of batches) {
    for (const job of batch) {
      byId.set(job.id, job);
    }
  }

  return Array.from(byId.values());
}