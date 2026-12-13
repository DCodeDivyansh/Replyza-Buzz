import crypto from "node:crypto";
import { prisma } from "@replyza/database";
import { interpolateVariables, type InterpolationContext } from "@replyza/shared";
import { workerEnv } from "../config/env";
import { getSimilarProducts } from "./similar-products.service";
import {
  sendDirectMessage,
  sendGenericTemplateMessage,
  sendPrivateReply,
  sendPrivateReplyWithQuickReply,
  type GenericTemplateElement,
  type QuickReplyOption,
} from "./instagram-graph.service";
import {
  sendFacebookMessengerMessage,
  sendFacebookPrivateReply,
} from "./facebook-graph.service";

export interface DeliverableProduct {
  id?: string;
  affiliateProductId?: string | null;
  name: string;
  imageUrl?: string | null;
  description?: string | null;
  affiliateUrl: string;
  price?: string | null;
  discountPrice?: string | null;
  ctaLabel?: string | null;
  customMessage?: string | null;
  couponCode?: string | null;
  brand?: string | null;
  stockStatus?: "IN_STOCK" | "OUT_OF_STOCK" | "UNKNOWN";
  outOfStockBehavior?: "PAUSE" | "SHOW_UNAVAILABLE" | "SWAP_ALTERNATIVE";
  notifyMeEnabled?: boolean;
  unavailable?: boolean;
}

export type CarouselChoiceModeType =
  | "SEND_ALL"
  | "ASK_IN_DM"
  | "COMMENT_NUMBER_OR_ASK";

export type ProductDeliveryModeType =
  | "SINGLE_MESSAGE"
  | "SEPARATE_MESSAGES"
  | "GENERIC_CARDS"
  | "SELECTION_PROMPT";

export interface DeliverProductsParams {
  platform?: "INSTAGRAM" | "FACEBOOK";
  executionId: string;
  automationId?: string;
  instagramUserId: string;
  accessToken: string;
  isPrivateReply: boolean;
  commentId?: string;
  recipientIgsid?: string;
  baseText: string;
  dmLink?: string | null;
  products: DeliverableProduct[];
  productDeliveryMode: ProductDeliveryModeType;
  carouselChoiceMode?: CarouselChoiceModeType;
  requestedProductIndex?: number | null;
  abVariant?: "A" | "B" | null;
  productIntroText?: string | null;
  productClosingText?: string | null;
  followUpEnabled?: boolean;
  followUpText?: string | null;
  selectedProductIndex?: number;
  baseContext: Omit<
    InterpolationContext,
    "productName" | "productUrl" | "couponCode" | "productPrice" | "brand"
  >;
}

function buildProductContext(
  baseContext: DeliverProductsParams["baseContext"],
  product?: DeliverableProduct,
  fallbackLink?: string | null
): InterpolationContext {
  return {
    ...baseContext,
    link: product?.affiliateUrl || fallbackLink || undefined,
    productName: product?.name ?? undefined,
    productUrl: product?.affiliateUrl || fallbackLink || undefined,
    couponCode: product?.couponCode ?? undefined,
    productPrice: product?.discountPrice || product?.price || undefined,
    brand: product?.brand ?? undefined,
  };
}

function formatProductLine(p: DeliverableProduct, index: number, numbered: boolean): string {
  const prefix = numbered ? `${index + 1}. ` : "";
  if (p.unavailable) {
    return `${prefix}${p.name}\nCurrently unavailable`;
  }
  const priceTag = p.discountPrice
    ? p.price
      ? ` (${p.discountPrice} — was ${p.price})`
      : ` (${p.discountPrice})`
    : p.price
    ? ` (${p.price})`
    : "";
  const coupon = p.couponCode ? `\n   Code: ${p.couponCode}` : "";
  const custom = p.customMessage ? `\n   ${p.customMessage}` : "";
  return `${prefix}${p.name}${priceTag}${custom}${coupon}\n${p.affiliateUrl}`;
}

function formatSingleMessageText(params: DeliverProductsParams): string {
  const firstProduct = params.products[0];
  const ctx = buildProductContext(params.baseContext, firstProduct, params.dmLink);

  const intro = interpolateVariables(
    params.productIntroText || params.baseText,
    ctx
  );

  if (params.products.length === 0) {
    return params.dmLink ? `${intro}\n${params.dmLink}` : intro;
  }

  const numbered = params.products.length > 1;
  const productLines = params.products
    .map((p, i) => formatProductLine(p, i, numbered))
    .join("\n\n");

  const closing = params.productClosingText
    ? `\n\n${interpolateVariables(params.productClosingText, ctx)}`
    : "";

  return `${intro}\n\n${productLines}${closing}`.slice(0, 1000);
}

async function getOrCreateTrackedUrl(
  automationId: string,
  productId: string | null | undefined,
  destinationUrl: string,
  abVariant?: "A" | "B" | null
): Promise<string> {
  if (!destinationUrl.startsWith("http://") && !destinationUrl.startsWith("https://")) {
    return destinationUrl;
  }
  if (destinationUrl.startsWith(`${workerEnv.publicApiUrl}/r/`)) {
    return destinationUrl;
  }
  try {
    const existing = await prisma.trackedLink.findFirst({
      where: {
        automationId,
        productId: productId ?? null,
        destinationUrl,
        abVariant: abVariant ?? null,
      },
      select: { shortCode: true },
    });
    if (existing) {
      return `${workerEnv.publicApiUrl}/r/${existing.shortCode}`;
    }
    const shortCode = crypto.randomBytes(5).toString("base64url");
    await prisma.trackedLink.create({
      data: {
        shortCode,
        automationId,
        productId: productId ?? null,
        abVariant: abVariant ?? null,
        destinationUrl,
      },
    });
    return `${workerEnv.publicApiUrl}/r/${shortCode}`;
  } catch {
    return destinationUrl;
  }
}

async function applyOutOfStockPolicy(
  products: DeliverableProduct[]
): Promise<{ products: DeliverableProduct[]; skippedAll: boolean }> {
  if (products.length === 0) return { products, skippedAll: false };

  const processed: DeliverableProduct[] = [];
  for (const p of products) {
    if (p.stockStatus === "OUT_OF_STOCK") {
      if (p.outOfStockBehavior === "PAUSE") {
        continue;
      }
      if (p.outOfStockBehavior === "SWAP_ALTERNATIVE" && p.affiliateProductId) {
        processed.push({ ...p, unavailable: true });
        const alts = await getSimilarProducts(p.affiliateProductId, 3).catch(() => []);
        for (const alt of alts) {
          processed.push({
            affiliateProductId: alt.id,
            name: alt.name,
            imageUrl: alt.imageUrl,
            description: alt.description,
            affiliateUrl: alt.affiliateUrl,
            price: alt.price,
            discountPrice: alt.discountPrice,
            ctaLabel: alt.ctaLabel,
            couponCode: alt.couponCode,
            brand: alt.brand,
            stockStatus: alt.stockStatus,
          });
        }
        continue;
      }
      processed.push({ ...p, unavailable: true });
      continue;
    }
    processed.push(p);
  }

  return {
    products: processed,
    skippedAll: processed.length === 0,
  };
}

/**
 * Delivers single or multiple product links via Instagram's official Messaging API,
 * respecting Meta's Private Reply vs. 24-hour IGSID messaging constraints.
 */
export async function deliverProducts(rawParams: DeliverProductsParams): Promise<string> {
  let effectiveProducts = rawParams.products;
  let effectiveDmLink = rawParams.dmLink ?? null;

  // Feature 5: If a specific 1-based product index was requested in comment, send ONLY that product
  if (
    rawParams.requestedProductIndex != null &&
    rawParams.requestedProductIndex >= 1 &&
    effectiveProducts[rawParams.requestedProductIndex - 1]
  ) {
    effectiveProducts = [effectiveProducts[rawParams.requestedProductIndex - 1]];
  }

  // Feature 4 & 11: Respect outOfStockBehavior (including SWAP_ALTERNATIVE)
  const stockResult = await applyOutOfStockPolicy(effectiveProducts);
  if (stockResult.skippedAll) {
    return "SKIPPED_OUT_OF_STOCK";
  }
  effectiveProducts = stockResult.products;

  // Feature 8: Wrap outgoing URLs in tracked /r/:shortCode redirect links
  if (rawParams.automationId) {
    effectiveProducts = await Promise.all(
      effectiveProducts.map(async (p) =>
        p.unavailable
          ? p
          : {
              ...p,
              affiliateUrl: await getOrCreateTrackedUrl(
                rawParams.automationId!,
                p.affiliateProductId,
                p.affiliateUrl,
                rawParams.abVariant
              ),
            }
      )
    );
    if (effectiveDmLink) {
      effectiveDmLink = await getOrCreateTrackedUrl(
        rawParams.automationId,
        null,
        effectiveDmLink,
        rawParams.abVariant
      );
    }
  }

  const effectiveChoiceMode = rawParams.carouselChoiceMode ?? "SEND_ALL";
  const effectiveDeliveryMode: ProductDeliveryModeType =
    rawParams.selectedProductIndex === undefined &&
    rawParams.requestedProductIndex == null &&
    effectiveProducts.length > 1 &&
    (effectiveChoiceMode === "ASK_IN_DM" ||
      effectiveChoiceMode === "COMMENT_NUMBER_OR_ASK")
      ? "SELECTION_PROMPT"
      : rawParams.productDeliveryMode;

  const params: DeliverProductsParams = {
    ...rawParams,
    products: effectiveProducts,
    dmLink: effectiveDmLink,
    productDeliveryMode: effectiveDeliveryMode,
  };

  const {
    executionId,
    instagramUserId,
    accessToken,
    isPrivateReply,
    commentId,
    recipientIgsid,
    products,
    productDeliveryMode,
    selectedProductIndex,
  } = params;

  const isFacebook = params.platform === "FACEBOOK";

  const doSendPrivateReply = (
    text: string,
    quickReplies?: QuickReplyOption[]
  ): Promise<string> => {
    if (!commentId) throw new Error("commentId is required for private reply");
    if (isFacebook) {
      return sendFacebookPrivateReply(accessToken, instagramUserId, commentId, {
        text,
        ...(quickReplies && quickReplies.length > 0 ? { quick_replies: quickReplies } : {}),
      });
    }
    if (quickReplies && quickReplies.length > 0) {
      return sendPrivateReplyWithQuickReply(
        instagramUserId,
        commentId,
        text,
        quickReplies,
        accessToken
      );
    }
    return sendPrivateReply(instagramUserId, commentId, text, accessToken);
  };

  const doSendDirectMessage = (
    recipientId: string,
    text: string,
    quickReplies?: QuickReplyOption[]
  ): Promise<string> => {
    if (isFacebook) {
      return sendFacebookMessengerMessage(accessToken, instagramUserId, recipientId, {
        text,
        ...(quickReplies && quickReplies.length > 0 ? { quick_replies: quickReplies } : {}),
      });
    }
    return sendDirectMessage(instagramUserId, recipientId, text, accessToken, quickReplies);
  };

  const doSendGenericCards = (
    recipientId: string,
    elements: GenericTemplateElement[]
  ): Promise<string> => {
    if (isFacebook) {
      return sendFacebookMessengerMessage(accessToken, instagramUserId, recipientId, {
        attachment: {
          type: "template",
          payload: {
            template_type: "generic",
            elements,
          },
        },
      });
    }
    return sendGenericTemplateMessage(instagramUserId, recipientId, elements, accessToken);
  };

  // 1. Private Reply path (recipient: { comment_id })
  // Meta allows only ONE private reply per comment and only text or text + quick_replies.
  if (isPrivateReply) {
    if (!commentId) {
      throw new Error("commentId is required for private reply delivery");
    }

    if (productDeliveryMode === "SELECTION_PROMPT" && products.length > 1) {
      const ctx = buildProductContext(params.baseContext, products[0], params.dmLink);
      const promptText = interpolateVariables(
        params.productIntroText || params.baseText || "Which product link would you like? Tap below 👇",
        ctx
      );
      const quickReplies: QuickReplyOption[] = products.slice(0, 13).map((p, idx) => ({
        content_type: "text",
        title: p.name.slice(0, 20),
        payload: `PRODUCT_SELECT:${executionId}:${idx}`,
      }));

      return doSendPrivateReply(promptText, quickReplies);
    }

    // Feature 12: Include "Notify me" quick reply when a product is out-of-stock or notifyMeEnabled
    const watchable = products.find(
      (p) => p.affiliateProductId && (p.unavailable || p.stockStatus === "OUT_OF_STOCK" || p.notifyMeEnabled)
    );
    const messageText = formatSingleMessageText(params);
    if (watchable?.affiliateProductId) {
      const watchType =
        watchable.unavailable || watchable.stockStatus === "OUT_OF_STOCK"
          ? "RESTOCK"
          : "PRICE_DROP";
      return doSendPrivateReply(messageText, [
        {
          content_type: "text",
          title: watchType === "RESTOCK" ? "Notify me on restock" : "Notify on price drop",
          payload: `WATCH_PRODUCT:${watchable.affiliateProductId}:${watchType}`,
        },
      ]);
    }
    return doSendPrivateReply(messageText);
  }

  // 2. Standard 24-hour DM path (recipient: { id: IGSID / PSID })
  if (!recipientIgsid) {
    throw new Error("recipientIgsid is required for standard DM delivery");
  }

  // If user selected a specific product from SELECTION_PROMPT
  if (
    productDeliveryMode === "SELECTION_PROMPT" &&
    selectedProductIndex !== undefined &&
    products[selectedProductIndex]
  ) {
    const chosen = products[selectedProductIndex];
    const ctx = buildProductContext(params.baseContext, chosen, params.dmLink);
    const intro = chosen.customMessage
      ? interpolateVariables(chosen.customMessage, ctx)
      : interpolateVariables(
          `Here is ${chosen.name}!`,
          ctx
        );
    const msg = `${intro}\n${formatProductLine(chosen, 0, false)}`.slice(0, 1000);
    const msgId = await doSendDirectMessage(recipientIgsid, msg);

    if (params.followUpEnabled && params.followUpText) {
      const followUp = interpolateVariables(params.followUpText, ctx).slice(0, 1000);
      await doSendDirectMessage(recipientIgsid, followUp).catch(() => {});
    }
    return msgId;
  }

  let primaryMessageId: string;

  if (productDeliveryMode === "GENERIC_CARDS" && products.length > 0) {
    const validElements: GenericTemplateElement[] = products
      .filter((p) => p.affiliateUrl.startsWith("https://") || p.affiliateUrl.startsWith("http://"))
      .slice(0, 10)
      .map((p) => {
        const subtitleParts = [
          p.brand,
          p.discountPrice ? `${p.discountPrice}${p.price ? ` (was ${p.price})` : ""}` : p.price,
          p.couponCode ? `Code: ${p.couponCode}` : null,
          p.description,
        ].filter(Boolean);

        return {
          title: p.name.slice(0, 80),
          subtitle: subtitleParts.join(" · ").slice(0, 80) || undefined,
          image_url:
            p.imageUrl && p.imageUrl.startsWith("https://")
              ? p.imageUrl
              : undefined,
          default_action: {
            type: "web_url" as const,
            url: p.affiliateUrl,
          },
          buttons: [
            {
              type: "web_url" as const,
              url: p.affiliateUrl,
              title: (p.ctaLabel || "Shop Now").slice(0, 20),
            },
          ],
        };
      });

    if (validElements.length > 0) {
      const ctx = buildProductContext(params.baseContext, products[0], params.dmLink);
      if (params.productIntroText || params.baseText) {
        const intro = interpolateVariables(
          params.productIntroText || params.baseText,
          ctx
        ).slice(0, 1000);
        await doSendDirectMessage(recipientIgsid, intro).catch(() => {});
      }

      try {
        primaryMessageId = await doSendGenericCards(recipientIgsid, validElements);
      } catch {
        // Fallback to formatted text if Meta rejects generic template for this account/payload
        primaryMessageId = await doSendDirectMessage(
          recipientIgsid,
          formatSingleMessageText(params)
        );
      }
    } else {
      primaryMessageId = await doSendDirectMessage(
        recipientIgsid,
        formatSingleMessageText(params)
      );
    }
  } else if (productDeliveryMode === "SEPARATE_MESSAGES" && products.length > 1) {
    const firstCtx = buildProductContext(params.baseContext, products[0], params.dmLink);
    const introText = interpolateVariables(
      params.productIntroText || params.baseText,
      firstCtx
    ).slice(0, 1000);
    primaryMessageId = await doSendDirectMessage(recipientIgsid, introText);

    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      const msg = formatProductLine(p, i, false).slice(0, 1000);
      primaryMessageId = await doSendDirectMessage(recipientIgsid, msg);
    }

    if (params.productClosingText) {
      const closing = interpolateVariables(params.productClosingText, firstCtx).slice(0, 1000);
      await doSendDirectMessage(recipientIgsid, closing).catch(() => {});
    }
  } else if (productDeliveryMode === "SELECTION_PROMPT" && products.length > 1) {
    const ctx = buildProductContext(params.baseContext, products[0], params.dmLink);
    const promptText = interpolateVariables(
      params.productIntroText || params.baseText || "Tap a product below to get its link 👇",
      ctx
    ).slice(0, 1000);
    const quickReplies: QuickReplyOption[] = products.slice(0, 13).map((p, idx) => ({
      content_type: "text",
      title: p.name.slice(0, 20),
      payload: `PRODUCT_SELECT:${executionId}:${idx}`,
    }));
    return doSendDirectMessage(recipientIgsid, promptText, quickReplies);
  } else {
    primaryMessageId = await doSendDirectMessage(
      recipientIgsid,
      formatSingleMessageText(params)
    );
  }

  // Send optional policy-compliant follow-up within the active 24h window
  if (params.followUpEnabled && params.followUpText) {
    const ctx = buildProductContext(params.baseContext, products[0], params.dmLink);
    const followUp = interpolateVariables(params.followUpText, ctx).slice(0, 1000);
    await doSendDirectMessage(recipientIgsid, followUp).catch(() => {});
  }

  return primaryMessageId;
}
