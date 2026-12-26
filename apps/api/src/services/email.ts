import { Queue } from "bullmq";
import { config, demo } from "../config.ts";
import { redisConnection } from "./jobs.ts";
let queue: Queue | undefined;
export function emailQueue() {
  return (queue ||= new Queue("tripai-email", {
    connection: redisConnection(),
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 10000 },
      removeOnComplete: true,
      removeOnFail: { age: 86400, count: 100 },
    },
  }));
}
export async function queueInvitation(
  email: string,
  url: string,
  title: string,
  key: string,
) {
  if (demo || !config.EMAIL_API_KEY || !config.EMAIL_FROM || !config.REDIS_URL)
    return false;
  await emailQueue().add("invitation", { email, url, title }, { jobId: key });
  return true;
}
