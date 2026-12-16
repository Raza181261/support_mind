import Redis from "ioredis";
import { env } from "./env";

export const redis = new Redis(env.redisUrl, { maxRetriesPerRequest: 2 });

redis.on("error", (error) => {
  console.error("[redis] error:", error.message);
});

export async function closeRedis(): Promise<void> {
  if (redis.status === "ready") {
    await redis.quit();
  } else {
    redis.disconnect();
  }
}
