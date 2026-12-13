export interface IntentClassifierConfig {
  keywords: string[];
  keywordMatchMode: string;
  keywordMatchLogic: string;
  intentDetectionEnabled: boolean;
  customIntentPhrases: string[];
  excludedPhrases: string[];
}

export interface IntentClassificationResult {
  outcome: "MATCH" | "AMBIGUOUS" | "NO_MATCH";
  reason: string;
  matchedPhrase?: string;
}

const DEFAULT_INTENT_PHRASES = [
  "pp",
  "price",
  "link",
  "link pls",
  "link please",
  "link bhejo",
  "price batao",
  "details",
  "dm",
  "dm me",
  "interested",
  "send link",
  "send me",
  "how much",
  "cost",
  "where to buy",
  "buy link",
];

const BUILT_IN_NEGATIVE_PATTERNS = [
  /\bnot\s+interested\b/i,
  /\bno\s+need\b/i,
  /\bdon'?t\s+(?:send|want)\b/i,
  /\bstop\s+sending\b/i,
  /\bmy\s+link\b/i,
  /\blink\s+in\s+bio\b/i,
  /\bchain\s+link\b/i,
  /\blink\s+bracelet\b/i,
  /\bbroken\s+link\b/i,
];

const BUYING_EMOJIS = ["🙋‍♀️", "🙋‍♂️", "🙋", "✋", "🤚", "😍", "🛍️", "🛍", "👇"];

const TYPO_CANONICAL_WORDS = ["link", "price", "details", "please", "interested", "bhejo", "batao"];

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

function normalizeCommentText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s?!]/gu, " ")
    // Collapse 3+ repeated characters (e.g. "linkkk" -> "link", "plsss" -> "pls", "priice" -> "price")
    .replace(/(.)\1{2,}/g, "$1")
    .replace(/(.)\1+/g, (m, ch) => (ch === "p" || ch === "e" || ch === "o" ? m : ch))
    .replace(/\s+/g, " ")
    .trim();
}

function collapseSplitTypos(normalized: string): string {
  // Handle single-letter split typos like "lin k" -> "link" or "p p" -> "pp"
  return normalized
    .replace(/\blin\s+k\b/g, "link")
    .replace(/\bli\s+nk\b/g, "link")
    .replace(/\bpri\s+ce\b/g, "price")
    .replace(/\bp\s+p\b/g, "pp");
}

function isEmojiOnlyBuyingIntent(raw: string): boolean {
  const trimmed = raw.replace(/\s+/g, "");
  if (!trimmed) return false;
  let remaining = trimmed;
  let hasBuyingEmoji = false;
  for (const emoji of BUYING_EMOJIS) {
    if (remaining.includes(emoji)) {
      hasBuyingEmoji = true;
      remaining = remaining.split(emoji).join("");
    }
  }
  // Allow trailing variation selectors or additional heart/sparkle emojis
  remaining = remaining.replace(/[\uFE0F\u200D❤️🔥✨💖🙏]/g, "");
  return hasBuyingEmoji && remaining.length === 0;
}

/**
 * Parse a 1-based product index from comments like:
 * "LINK 2", "2", "#3", "3rd one", "no 2", "number 4", "item 1".
 */
export function extractRequestedProductIndex(
  commentText: string,
  maxProducts: number
): number | null {
  if (maxProducts <= 0) return null;
  const trimmed = commentText.trim();
  if (!trimmed) return null;

  const patterns = [
    /^(?:#|no\.?\s*|number\s+|item\s+|product\s+|link\s+)?(\d{1,2})(?:st|nd|rd|th)?(?:\s+one)?$/i,
    /\b(?:link|no\.?|number|item|product|#)\s*(\d{1,2})\b/i,
    /\b(\d{1,2})(?:st|nd|rd|th)\s+one\b/i,
  ];

  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    if (match?.[1]) {
      const idx = Number.parseInt(match[1], 10);
      if (Number.isFinite(idx) && idx >= 1 && idx <= maxProducts) {
        return idx;
      }
    }
  }

  return null;
}

/**
 * Deterministic comment intent classifier with typo/elongation tolerance,
 * Hinglish & emoji support, and ambiguous/negative-context flagging.
 */
export function classifyCommentIntent(
  commentText: string,
  config: IntentClassifierConfig
): IntentClassificationResult {
  const raw = commentText.trim();
  if (!raw) {
    return { outcome: "NO_MATCH", reason: "Empty comment" };
  }

  const normalized = collapseSplitTypos(normalizeCommentText(raw));
  const tokens = normalized.split(" ").filter(Boolean);

  // 1. Check owner excluded phrases and negative/unrelated contexts first
  for (const excluded of config.excludedPhrases) {
    const ex = excluded.trim().toLowerCase();
    if (ex && raw.toLowerCase().includes(ex)) {
      return {
        outcome: "AMBIGUOUS",
        reason: `Matched excluded phrase "${excluded}"`,
        matchedPhrase: excluded,
      };
    }
  }

  for (const negPattern of BUILT_IN_NEGATIVE_PATTERNS) {
    if (negPattern.test(raw)) {
      return {
        outcome: "AMBIGUOUS",
        reason: "Contains negative or unrelated link reference",
      };
    }
  }

  // 2. Exact / configured keyword matching
  const lowerKeywords = config.keywords
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);

  if (lowerKeywords.length > 0) {
    const matchFn = (kw: string) => {
      if (config.keywordMatchMode === "EXACT") {
        return normalized === kw || raw.toLowerCase() === kw;
      }
      return normalized.includes(kw) || raw.toLowerCase().includes(kw);
    };

    const matchedKeywords = lowerKeywords.filter(matchFn);
    const keywordMatched =
      config.keywordMatchLogic === "ALL_KEYWORDS"
        ? matchedKeywords.length === lowerKeywords.length
        : matchedKeywords.length > 0;

    if (keywordMatched) {
      return {
        outcome: "MATCH",
        reason: "Matched configured keyword",
        matchedPhrase: matchedKeywords[0],
      };
    }
  }

  if (!config.intentDetectionEnabled) {
    return { outcome: "NO_MATCH", reason: "No keyword matched" };
  }

  // 3. Emoji-only buying signals
  if (isEmojiOnlyBuyingIntent(raw)) {
    return {
      outcome: "MATCH",
      reason: "Matched emoji buying signal",
      matchedPhrase: raw,
    };
  }

  // 4. Built-in + custom intent phrases
  const allPhrases = [
    ...DEFAULT_INTENT_PHRASES,
    ...config.customIntentPhrases.map((p) => p.trim().toLowerCase()).filter(Boolean),
  ];

  for (const phrase of allPhrases) {
    if (
      normalized === phrase ||
      normalized.startsWith(`${phrase} `) ||
      normalized.endsWith(` ${phrase}`) ||
      normalized.includes(` ${phrase} `)
    ) {
      return {
        outcome: "MATCH",
        reason: "Matched buying intent phrase",
        matchedPhrase: phrase,
      };
    }
  }

  // 5. Typo tolerance on short comments (e.g., "lin k", "linkkk", "priice", "plsss")
  if (tokens.length <= 4) {
    for (const token of tokens) {
      if (token.length < 3) continue;
      for (const target of TYPO_CANONICAL_WORDS) {
        if (levenshtein(token, target) <= 1) {
          return {
            outcome: "MATCH",
            reason: `Matched normalized intent typo (${token} -> ${target})`,
            matchedPhrase: target,
          };
        }
      }
    }
  }

  return { outcome: "NO_MATCH", reason: "No buying intent detected" };
}

const SPAM_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\bfollow\s+me\b/i, reason: "Self-promotion (follow me)" },
  { pattern: /\bcheck\s+(?:out\s+)?my\s+(?:bio|page|profile|channel)\b/i, reason: "Self-promotion (check bio/profile)" },
  { pattern: /\bdm\s+(?:me\s+)?for\s+(?:collab|promotion|promo|paid)\b/i, reason: "Spam promo/collab solicitation" },
  { pattern: /\bfree\s+followers\b/i, reason: "Spam bot phrase" },
  { pattern: /\bhttps?:\/\/\S+/i, reason: "Unsolicited external URL in comment" },
  { pattern: /\b(?:fuck|bitch|scammer|fraud|stupid\s+bot)\b/i, reason: "Abusive or spam language" },
];

export function isSpamComment(commentText: string): {
  isSpam: boolean;
  reason?: string;
} {
  const trimmed = commentText.trim();
  if (!trimmed) return { isSpam: false };

  for (const entry of SPAM_PATTERNS) {
    if (entry.pattern.test(trimmed)) {
      return { isSpam: true, reason: entry.reason };
    }
  }
  return { isSpam: false };
}
