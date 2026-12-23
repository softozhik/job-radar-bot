import type { JobPost } from "./types.js";
import { type FilterRules } from "./storage.js";

function isValidPostType(post: JobPost): boolean {
  const title = post.title.toLowerCase();

  if (post.source === "r/forhire" || post.source === "r/freelance_forhire") {
    return title.includes("[hiring]") && !title.includes("[for hire]");
  }
  if (post.source === "r/slavelabour") {
    return title.includes("[task]") && !title.includes("[offer]");
  }
  if (post.source === "r/ethdev") {
    const text = `${title} ${post.body.toLowerCase()}`;
    return (
      !title.includes("[for hire]") &&
      (text.includes("hiring") ||
        text.includes("looking for") ||
        text.includes("bounty") ||
        text.includes("freelance") ||
        text.includes("paid"))
    );
  }
  return true;
}

function hasWord(text: string, keyword: string): boolean {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i").test(text);
}

export function filterJobPost(post: JobPost, rules: FilterRules): JobPost | null {
  if (!isValidPostType(post)) return null;

  const fullText = `${post.title}\n${post.body}`.toLowerCase();

  if (rules.exclude.some((kw) => hasWord(fullText, kw))) {
    return null;
  }

  const matchedKeywords = rules.include.filter((kw) =>
    hasWord(fullText, kw),
  );

  if (matchedKeywords.length === 0) {
    return null;
  }

  return { ...post, matchedKeywords };
}
