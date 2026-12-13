
import { Worker, Queue } from "bullmq";
import { prisma } from "@replyza/database";
import { redisConnection } from "./config/redis";
import { processAutomationJob } from "./processors/automation.processor";
import { checkTokenExpirations } from "./processors/token-expiry.processor";
import { processFollowCheckJob } from "./processors/follow-check.processor";
import { processScheduleBindingJob } from "./processors/schedule-binding.processor";
import { runLinkHealthScan } from "./processors/link-health.processor";
import { runProductSyncScan } from "./processors/product-sync.processor";
import { runFollowUnlockPoll } from "./processors/follow-unlock-poller.processor";
import { processUnclickedFollowupJob } from "./processors/unclicked-followup.processor";
import { processOutboundWebhookJob } from "./processors/outbound-webhook.processor";
import {
  dispatchPendingOutboxEvents,
  recoverOrphanedRecords,
} from "./services/outbox-dispatcher.service";

const worker = new Worker(
  "automation-processing",
  processAutomationJob,
  {
    connection: redisConnection,
    concurrency: 10,
    // Rate-limited to respect Meta's documented 750/hr private-reply limit (~12/min safe burst buffer)
    limiter: {
      max: 180,
      duration: 60_000,
    },
  }
);

const followCheckWorker = new Worker(
  "follow-check-processing",
  processFollowCheckJob,
  {
    connection: redisConnection,
    concurrency: 10,
  }
);

const scheduleBindingWorker = new Worker(
  "schedule-binding",
  processScheduleBindingJob,
  {
    connection: redisConnection,
    concurrency: 5,
  }
);

scheduleBindingWorker.on("failed", (job, error) => {
  console.error(
    `[ScheduleBindingWorker] Job failed: ${job?.id ?? "unknown"}`,
    error.message
  );
});

followCheckWorker.on("completed", (job) => {
  console.log(`[FollowCheckWorker] Job completed: ${job.id}`);
});

followCheckWorker.on("failed", async (job, error) => {
  console.error(
    `[FollowCheckWorker] Job failed: ${job?.id ?? "unknown"}`,
    error.message
  );

  const maxAttempts = job?.opts?.attempts ?? 1;
  if (job?.data?.executionId && job.attemptsMade >= maxAttempts) {
    await prisma.automationExecution
      .updateMany({
        where: {
          id: job.data.executionId,
          followCheckStatus: { in: ["PROCESSING", "RETRY_PENDING", "PENDING"] },
        },
        data: {
          followCheckStatus: "FAILED",
          followCheckError: `Exhausted retry attempts: ${error.message}`,
          errorMessage: `Follow verification failed after retries: ${error.message}`,
        },
      })
      .catch((dbErr) => {
        console.error("[FollowCheckWorker] Failed to persist exhausted failure:", dbErr);
      });
  }
});

// Token expiry checker queue & repeatable job
const tokenExpiryQueue = new Queue("token-expiry-checker", {
  connection: redisConnection,
});

const tokenExpiryWorker = new Worker(
  "token-expiry-checker",
  async () => {
    console.log("[Token Expiry Checker] Scanning for expiring or expired tokens...");
    const stats = await checkTokenExpirations();
    console.log("[Token Expiry Checker] Scan complete:", stats);
  },
  {
    connection: redisConnection,
    concurrency: 1,
  }
);

// Schedule daily check (every 24 hours) and run once on start
async function initTokenExpirySchedule() {
  try {
    await tokenExpiryQueue.add(
      "daily-token-check",
      {},
      {
        repeat: {
          every: 24 * 60 * 60 * 1000,
        },
        removeOnComplete: true,
        removeOnFail: 10,
      }
    );
    // Initial run
    await checkTokenExpirations();
  } catch (err) {
    console.warn("[Worker] Could not register token expiry repeatable job:", err);
  }
}

initTokenExpirySchedule();

// Link health checker queue & repeatable job (every 6 hours)
const linkHealthQueue = new Queue("link-health-checker", {
  connection: redisConnection,
});

const linkHealthWorker = new Worker(
  "link-health-checker",
  async () => {
    console.log("[LinkHealthChecker] Scanning active automation product links...");
    const stats = await runLinkHealthScan();
    console.log("[LinkHealthChecker] Scan complete:", stats);
  },
  {
    connection: redisConnection,
    concurrency: 1,
  }
);

async function initLinkHealthSchedule() {
  try {
    await linkHealthQueue.add(
      "periodic-link-health-check",
      {},
      {
        repeat: {
          every: 6 * 60 * 60 * 1000,
        },
        removeOnComplete: true,
        removeOnFail: 10,
      }
    );
  } catch (err) {
    console.warn("[Worker] Could not register link health repeatable job:", err);
  }
}

initLinkHealthSchedule();

// Price & stock sync queue & repeatable job (every 12 hours)
const productSyncQueue = new Queue("product-sync-checker", {
  connection: redisConnection,
});

const productSyncWorker = new Worker(
  "product-sync-checker",
  async () => {
    console.log("[ProductSync] Scanning active automation product prices and stock...");
    const stats = await runProductSyncScan();
    console.log("[ProductSync] Scan complete:", stats);
  },
  {
    connection: redisConnection,
    concurrency: 1,
  }
);

async function initProductSyncSchedule() {
  try {
    await productSyncQueue.add(
      "periodic-product-sync",
      {},
      {
        repeat: {
          every: 12 * 60 * 60 * 1000,
        },
        removeOnComplete: true,
        removeOnFail: 10,
      }
    );
  } catch (err) {
    console.warn("[Worker] Could not register product sync repeatable job:", err);
  }
}

initProductSyncSchedule();

// Follow-gate auto-unlock poller (every 2 minutes)
const followUnlockPollerQueue = new Queue("follow-unlock-poller", {
  connection: redisConnection,
});

const followUnlockPollerWorker = new Worker(
  "follow-unlock-poller",
  async () => {
    const stats = await runFollowUnlockPoll();
    if (stats.unlocked > 0 || stats.expired > 0) {
      console.log("[FollowUnlockPoller] Cycle complete:", stats);
    }
  },
  {
    connection: redisConnection,
    concurrency: 1,
  }
);

async function initFollowUnlockPoller() {
  try {
    await followUnlockPollerQueue.add(
      "poll-pending-follow-unlocks",
      {},
      {
        repeat: {
          every: 2 * 60 * 1000,
        },
        removeOnComplete: true,
        removeOnFail: 10,
      }
    );
  } catch (err) {
    console.warn("[Worker] Could not register follow unlock poller:", err);
  }
}

initFollowUnlockPoller();

// Unclicked product follow-up worker
const unclickedFollowupWorker = new Worker(
  "unclicked-followup",
  processUnclickedFollowupJob,
  {
    connection: redisConnection,
    concurrency: 5,
  }
);

// Outbound webhook delivery worker
const outboundWebhookWorker = new Worker(
  "outbound-webhook",
  processOutboundWebhookJob,
  {
    connection: redisConnection,
    concurrency: 5,
  }
);

worker.on("ready", () => {
  console.log("[Worker] Ready and waiting for jobs");
});

worker.on("completed", (job) => {
  console.log(`[Worker] Job completed: ${job.id}`);
});

worker.on("failed", async (job, error) => {
  console.error(
    `[Worker] Job failed: ${job?.id ?? "unknown"}`,
    error.message
  );

  const maxAttempts = job?.opts?.attempts ?? 1;
  if (job?.data?.executionId && job.attemptsMade >= maxAttempts) {
    try {
      await prisma.$transaction(async (tx) => {
        const exec = await tx.automationExecution.findUnique({
          where: { id: job.data.executionId },
          select: {
            id: true,
            webhookEventId: true,
            publicReplyStatus: true,
            privateReplyStatus: true,
            status: true,
          },
        });
        if (!exec || exec.status === "COMPLETED" || exec.status === "FAILED") {
          return;
        }
        await tx.automationExecution.update({
          where: { id: exec.id },
          data: {
            status:
              exec.publicReplyStatus === "SUCCESS" ||
              exec.privateReplyStatus === "SUCCESS"
                ? "PARTIAL"
                : "FAILED",
            publicReplyStatus:
              exec.publicReplyStatus === "RETRY_PENDING"
                ? "FAILED"
                : exec.publicReplyStatus,
            privateReplyStatus:
              exec.privateReplyStatus === "RETRY_PENDING"
                ? "FAILED"
                : exec.privateReplyStatus,
            errorMessage: `Exhausted all retry attempts: ${error.message}`,
            completedAt: new Date(),
            leaseToken: null,
            leaseExpiresAt: null,
          },
        });
        await tx.webhookEvent.update({
          where: { id: exec.webhookEventId },
          data: { status: "FAILED", processedAt: new Date() },
        });
      });
    } catch (dbErr) {
      console.error("[Worker] Failed to persist dead-letter execution state:", dbErr);
    }
  }
});

worker.on("error", (error) => {
  console.error("[Worker] Error:", error.message);
});

let isDispatchingOutbox = false;
const outboxTimer = setInterval(() => {
  if (isDispatchingOutbox) return;
  isDispatchingOutbox = true;
  void dispatchPendingOutboxEvents()
    .catch((err) => {
      console.error("[OutboxDispatcher] Error:", err);
    })
    .finally(() => {
      isDispatchingOutbox = false;
    });
}, 1_000);

const recoveryTimer = setInterval(() => {
  void recoverOrphanedRecords().catch((err) => {
    console.error("[OrphanRecovery] Error:", err);
  });
}, 30_000);

// Run initial outbox dispatch & recovery on startup
void recoverOrphanedRecords()
  .then(() => dispatchPendingOutboxEvents())
  .catch((err) => {
    console.error("[Worker] Startup outbox/recovery error:", err);
  });

async function shutdown(signal: string) {
  console.log(`[Worker] Received ${signal}; shutting down`);

  clearInterval(outboxTimer);
  clearInterval(recoveryTimer);

  await worker.close();
  await followCheckWorker.close();
  await scheduleBindingWorker.close();
  await tokenExpiryWorker.close();
  await tokenExpiryQueue.close();
  await linkHealthWorker.close();
  await linkHealthQueue.close();
  await productSyncWorker.close();
  await productSyncQueue.close();
  await followUnlockPollerWorker.close();
  await followUnlockPollerQueue.close();
  await unclickedFollowupWorker.close();
  await outboundWebhookWorker.close();
  await redisConnection.quit();
  await prisma.$disconnect();

  process.exit(0);
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
