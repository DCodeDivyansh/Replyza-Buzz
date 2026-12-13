import { Queue } from "bullmq";
import { redisConnection } from "./automation.queue";

export interface OutboundWebhookJobData {
  deliveryId: string;
}

export const outboundWebhookQueue = new Queue<OutboundWebhookJobData>(
  "outbound-webhook",
  {
    connection: redisConnection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 3_000 },
      removeOnComplete: true,
      removeOnFail: 100,
    },
  }
);

export async function enqueueOutboundWebhookDelivery(deliveryId: string) {
  await outboundWebhookQueue.add(
    "deliver-outbound-webhook",
    { deliveryId },
    { jobId: `wh-deliv__${deliveryId}` }
  );
}
