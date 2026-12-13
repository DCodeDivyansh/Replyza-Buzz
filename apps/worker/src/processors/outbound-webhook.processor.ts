import crypto from "node:crypto";
import type { Job } from "bullmq";
import { prisma } from "@replyza/database";

export interface OutboundWebhookJobData {
  deliveryId: string;
}

export function signWebhookPayload(payloadJson: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payloadJson).digest("hex");
}

export async function processOutboundWebhookJob(
  job: Job<OutboundWebhookJobData>
): Promise<"SUCCESS" | "SKIPPED"> {
  const { deliveryId } = job.data;

  const delivery = await prisma.webhookDelivery.findUnique({
    where: { id: deliveryId },
    include: {
      webhook: true,
    },
  });

  if (!delivery || !delivery.webhook.isActive) {
    return "SKIPPED";
  }

  const payloadJson = JSON.stringify(delivery.payload);
  const signature = signWebhookPayload(payloadJson, delivery.webhook.signingSecret);
  const nextAttempts = delivery.attempts + 1;
  const now = new Date();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(delivery.webhook.url, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "X-Replyza-Event": delivery.event,
        "X-Replyza-Signature": `sha256=${signature}`,
        "User-Agent": "ReplyzaWebhook/1.0",
      },
      body: payloadJson,
    });

    const snippet = (await res.text().catch(() => "")).slice(0, 300);

    if (res.ok) {
      await prisma.webhookDelivery.update({
        where: { id: delivery.id },
        data: {
          status: "SUCCESS",
          httpStatus: res.status,
          responseSnippet: snippet,
          attempts: nextAttempts,
          lastAttemptAt: now,
        },
      });
      return "SUCCESS";
    }

    await prisma.webhookDelivery.update({
      where: { id: delivery.id },
      data: {
        status: "FAILED",
        httpStatus: res.status,
        responseSnippet: snippet,
        attempts: nextAttempts,
        lastAttemptAt: now,
      },
    });

    if (res.status >= 500 || res.status === 429) {
      throw new Error(`Webhook endpoint returned HTTP ${res.status}`);
    }
    return "SKIPPED";
  } catch (err) {
    await prisma.webhookDelivery.update({
      where: { id: delivery.id },
      data: {
        status: "FAILED",
        responseSnippet: err instanceof Error ? err.message.slice(0, 300) : "Request failed",
        attempts: nextAttempts,
        lastAttemptAt: now,
      },
    });
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}
