import type { JobPost } from "./types.js";

const INCLUDE_KEYWORDS = [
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
  "bounty alert",
  "opportunityies",
  "literature",
  "amino acid",
  "nitroplast",
  "distinguish path",
];

const EXCLUDE_KEYWORDS = [
  "for hire",
  "offer",
  "unpaid",
  "equity only",
  "revenue share",
  "rev share",
  "solana",
  "rust",
  "flutter",
  "swift",
  "bounty claim",
  "seeking work",
  "wordpress",
  "shopify",
  "graphic design",
  "video edit",
  "logo design",
  "beta tester",
  "dependency dashboard",
  "dependabot",
  "renovate",
];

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

export function filterJobPost(post: JobPost): JobPost | null {
  if (!isValidPostType(post)) return null;

  const fullText = `${post.title}\n${post.body}`.toLowerCase();

  if (EXCLUDE_KEYWORDS.some((kw) => hasWord(fullText, kw))) {
    return null;
  }

  const matchedKeywords = INCLUDE_KEYWORDS.filter((kw) =>
    hasWord(fullText, kw),
  );

  if (matchedKeywords.length === 0) {
    return null;
  }

  return { ...post, matchedKeywords };
}
