import { Queue } from "bullmq";
import { redisConnection } from "../config/redis";

export interface UnclickedFollowupJobData {
  executionId: string;
}

export const unclickedFollowupQueue = new Queue<UnclickedFollowupJobData>(
  "unclicked-followup",
  {
    connection: redisConnection,
    defaultJobOptions: {
      attempts: 2,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: true,
      removeOnFail: 25,
    },
  }
);

export async function scheduleUnclickedFollowup(
  executionId: string,
  delayMinutes: number
): Promise<void> {
  const delayMs = Math.max(1, delayMinutes) * 60_000;
  await unclickedFollowupQueue.add(
    "check-unclicked-followup",
    { executionId },
    {
      jobId: `unclicked-followup__${executionId}`,
      delay: delayMs,
    }
  );
}
