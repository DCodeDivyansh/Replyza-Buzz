import crypto from "node:crypto";
import { prisma, type TeamRole } from "@replyza/database";
import { enqueueOutboundWebhookDelivery } from "../queues/outbound-webhook.queue";
import { recordAuditLog } from "./audit.service";
import { assertSafeExternalUrl } from "./product.service";

export const VALID_WEBHOOK_EVENTS = [
  "link.clicked",
  "automation.triggered",
  "commission.recorded",
  "link.broken",
  "product.out_of_stock",
  "webhook.test",
] as const;

export function signOutboundWebhookPayload(payloadJson: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payloadJson).digest("hex");
}

export function verifyOutboundWebhookSignature(
  payloadJson: string,
  secret: string,
  signature: string
): boolean {
  const expected = signOutboundWebhookPayload(payloadJson, secret);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function listOutboundWebhooks(workspaceOwnerId: string) {
  return prisma.outboundWebhook.findMany({
    where: { workspaceOwnerId },
    select: {
      id: true,
      name: true,
      url: true,
      events: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function createOutboundWebhook(
  workspaceOwnerId: string,
  actorUserId: string,
  actorRole: TeamRole,
  input: { name: string; url: string; events: string[] }
) {
  await assertSafeExternalUrl(input.url);
  const signingSecret = `whsec_${crypto.randomBytes(24).toString("hex")}`;

  const created = await prisma.outboundWebhook.create({
    data: {
      workspaceOwnerId,
      name: input.name.trim(),
      url: input.url.trim(),
      signingSecret,
      events: input.events,
      isActive: true,
    },
  });

  recordAuditLog({
    workspaceOwnerId,
    actorUserId,
    actorRole,
    action: "WEBHOOK_CREATED",
    entityType: "OutboundWebhook",
    entityId: created.id,
    metadata: { name: created.name, url: created.url, events: created.events },
  });

  return {
    webhook: {
      id: created.id,
      name: created.name,
      url: created.url,
      events: created.events,
      isActive: created.isActive,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    },
    signingSecret,
  };
}

export async function updateOutboundWebhook(
  workspaceOwnerId: string,
  actorUserId: string,
  actorRole: TeamRole,
  webhookId: string,
  input: { name?: string; url?: string; events?: string[]; isActive?: boolean }
) {
  const existing = await prisma.outboundWebhook.findFirst({
    where: { id: webhookId, workspaceOwnerId },
    select: { id: true },
  });
  if (!existing) return null;

  if (input.url) {
    await assertSafeExternalUrl(input.url);
  }

  const updated = await prisma.outboundWebhook.update({
    where: { id: webhookId },
    data: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.url !== undefined ? { url: input.url.trim() } : {}),
      ...(input.events !== undefined ? { events: input.events } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    select: {
      id: true,
      name: true,
      url: true,
      events: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  recordAuditLog({
    workspaceOwnerId,
    actorUserId,
    actorRole,
    action: "WEBHOOK_UPDATED",
    entityType: "OutboundWebhook",
    entityId: webhookId,
    metadata: input,
  });

  return updated;
}

export async function deleteOutboundWebhook(
  workspaceOwnerId: string,
  actorUserId: string,
  actorRole: TeamRole,
  webhookId: string
) {
  const existing = await prisma.outboundWebhook.findFirst({
    where: { id: webhookId, workspaceOwnerId },
    select: { id: true, name: true },
  });
  if (!existing) return false;

  await prisma.outboundWebhook.delete({ where: { id: webhookId } });

  recordAuditLog({
    workspaceOwnerId,
    actorUserId,
    actorRole,
    action: "WEBHOOK_DELETED",
    entityType: "OutboundWebhook",
    entityId: webhookId,
    metadata: { name: existing.name },
  });

  return true;
}

export async function listWebhookDeliveries(
  workspaceOwnerId: string,
  webhookId: string
) {
  const webhook = await prisma.outboundWebhook.findFirst({
    where: { id: webhookId, workspaceOwnerId },
    select: { id: true },
  });
  if (!webhook) return null;

  return prisma.webhookDelivery.findMany({
    where: { webhookId },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
}

export async function dispatchOutboundWebhookEvent(
  workspaceOwnerId: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  const webhooks = await prisma.outboundWebhook.findMany({
    where: {
      workspaceOwnerId,
      isActive: true,
      events: { has: event },
    },
    select: { id: true },
  });

  for (const wh of webhooks) {
    const delivery = await prisma.webhookDelivery.create({
      data: {
        webhookId: wh.id,
        event,
        payload: {
          event,
          timestamp: new Date().toISOString(),
          data: payload,
        } as object,
        status: "PENDING",
      },
      select: { id: true },
    });

    await enqueueOutboundWebhookDelivery(delivery.id).catch(() => {});
  }
}

export async function sendTestOutboundWebhook(
  workspaceOwnerId: string,
  webhookId: string
) {
  const webhook = await prisma.outboundWebhook.findFirst({
    where: { id: webhookId, workspaceOwnerId },
    select: { id: true },
  });
  if (!webhook) return null;

  const delivery = await prisma.webhookDelivery.create({
    data: {
      webhookId: webhook.id,
      event: "webhook.test",
      payload: {
        event: "webhook.test",
        timestamp: new Date().toISOString(),
        data: { message: "Hello from Replyza Buzz!" },
      },
      status: "PENDING",
    },
  });

  await enqueueOutboundWebhookDelivery(delivery.id).catch(() => {});
  return delivery;
}
