import { redis } from "../../config/redis";
import { env } from "../../config/env";

export type RateLimitRule = {
  name: string;
  windowSeconds: number;
  max: number;
};
export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

// Counts how many times `identifier` did something in the current time window.
export async function consumeRateLimit(
  rule: RateLimitRule,
  identifier: string,
): Promise<RateLimitResult> {
  if (!env.rateLimitEnabled) {
    return { allowed: true, remaining: rule.max, retryAfterSeconds: 0 };
  }

  const key = `rl:${rule.name}:${identifier}`;
  const windowMs = rule.windowSeconds * 1000;

  try {
    // One atomic step: create the counter with an expiry if missing, add 1, read the time left
    const results = await redis
      .multi()
      .set(key, 0, "PX", windowMs, "NX")
      .incr(key)
      .pttl(key)
      .exec();

    if (!results) {
      throw new Error("Redis returned no result");
    }
    const [incrError, count] = results[1];
    const [ttlError, ttlMs] = results[2];
    if (incrError || ttlError) {
      throw incrError ?? ttlError;
    }

    const used = Number(count);
    const allowed = used <= rule.max;
    const msLeft = Number(ttlMs) > 0 ? Number(ttlMs) : windowMs;

    return {
      allowed,
      remaining: Math.max(0, rule.max - used),
      retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil(msLeft / 1000)),
    };
  } catch (error) {
    // If Redis is down we let the request through rather than block every user
    console.error(
      "[rate-limit] Redis unavailable, allowing the request:",
      (error as Error).message,
    );
    return { allowed: true, remaining: rule.max, retryAfterSeconds: 0 };
  }
}
