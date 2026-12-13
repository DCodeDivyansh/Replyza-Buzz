export interface ProductFaqItem {
  question: string;
  answer: string;
}

export interface ProductFaqData {
  codAvailable?: boolean | null;
  deliveryDays?: string | null;
  returnPolicy?: string | null;
  sizesAvailable?: string | null;
  customFaqs?: ProductFaqItem[];
}

export type FaqMatchResult =
  | { type: "ANSWERED"; topic: string; answer: string }
  | { type: "HANDOFF"; reason: string }
  | { type: "NOT_A_QUESTION" };

const QUESTION_INDICATORS = [
  "?",
  "kya",
  "kab",
  "kitne",
  "kitna",
  "kaisa",
  "kaise",
  "what",
  "when",
  "where",
  "which",
  "how",
  "does",
  "is it",
  "will it",
  "available",
  "suit",
  "height",
  "fabric",
  "material",
  "cod",
  "size",
  "delivery",
  "return",
  "exchange",
];

export function isQuestionMessage(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (!lower) return false;
  if (lower.includes("?")) return true;
  return QUESTION_INDICATORS.some((ind) => {
    if (ind === "?") return false;
    return new RegExp(`\\b${ind.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(lower);
  });
}

export function matchProductFaq(
  messageText: string,
  faqData: ProductFaqData | null | undefined,
  productPrice?: string | null
): FaqMatchResult {
  const lower = messageText.trim().toLowerCase();
  if (!lower) return { type: "NOT_A_QUESTION" };

  if (faqData) {
    // 1. Custom FAQs first (exact/keyword overlap)
    if (Array.isArray(faqData.customFaqs)) {
      for (const item of faqData.customFaqs) {
        if (!item.question || !item.answer) continue;
        const qWords = item.question
          .toLowerCase()
          .split(/\s+/)
          .filter((w) => w.length >= 3);
        const hits = qWords.filter((w) => lower.includes(w));
        if (hits.length >= Math.min(2, qWords.length) && hits.length > 0) {
          return {
            type: "ANSWERED",
            topic: "custom",
            answer: item.answer,
          };
        }
      }
    }

    // 2. COD / Cash on delivery
    if (/\b(cod|cash on delivery|cash delivery)\b/i.test(lower)) {
      if (faqData.codAvailable === true) {
        return {
          type: "ANSWERED",
          topic: "cod",
          answer: "Yes! Cash on Delivery (COD) is available for this product.",
        };
      }
      if (faqData.codAvailable === false) {
        return {
          type: "ANSWERED",
          topic: "cod",
          answer: "Cash on Delivery (COD) is not available for this item—prepaid checkout only.",
        };
      }
    }

    // 3. Delivery / Shipping time
    if (/\b(delivery|shipping|ship|kitne din|kab aayega|arrive|dispatch)\b/i.test(lower)) {
      if (faqData.deliveryDays) {
        return {
          type: "ANSWERED",
          topic: "delivery",
          answer: `Estimated delivery time: ${faqData.deliveryDays}.`,
        };
      }
    }

    // 4. Return / Exchange policy
    if (/\b(return|exchange|refund|wapas)\b/i.test(lower)) {
      if (faqData.returnPolicy) {
        return {
          type: "ANSWERED",
          topic: "returns",
          answer: `Return & Exchange Policy: ${faqData.returnPolicy}.`,
        };
      }
    }

    // 5. Sizes available
    if (/\b(size|sizes|fitting|xs|xxl|xl|medium|large|small)\b/i.test(lower)) {
      if (faqData.sizesAvailable) {
        return {
          type: "ANSWERED",
          topic: "sizes",
          answer: `Available sizes: ${faqData.sizesAvailable}.`,
        };
      }
    }
  }

  // 6. Price fact if asked
  if (/\b(price|cost|kitne ka|kitna)\b/i.test(lower) && productPrice) {
    return {
      type: "ANSWERED",
      topic: "price",
      answer: `The current listed price is ${productPrice}.`,
    };
  }

  if (isQuestionMessage(messageText)) {
    return {
      type: "HANDOFF",
      reason: "Question has no owner-approved FAQ answer",
    };
  }

  return { type: "NOT_A_QUESTION" };
}
