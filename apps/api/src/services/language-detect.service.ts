export type DetectedLanguage = "en" | "hi" | "hinglish";

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

const HINGLISH_MARKERS = [
  "bhejo",
  "batao",
  "didi",
  "iska",
  "ye wala",
  "yeh wala",
  "kya",
  "hai",
  "milega",
  "chahiye",
  "kitne",
  "kitna",
  "karo",
  "plz bhejo",
  "pls bhejo",
  "kaisa",
  "kab",
  "wapas",
  "behen",
  "bhai",
];

export function detectCommentLanguage(text: string): DetectedLanguage {
  const trimmed = text.trim();
  if (!trimmed) return "en";

  if (DEVANAGARI_REGEX.test(trimmed)) {
    return "hi";
  }

  const lower = trimmed.toLowerCase();
  for (const marker of HINGLISH_MARKERS) {
    if (new RegExp(`\\b${marker.replace(/\s+/g, "\\s+")}\\b`, "i").test(lower)) {
      return "hinglish";
    }
  }

  return "en";
}
