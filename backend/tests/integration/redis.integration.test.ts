import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";
import { redis } from "../../src/config/redis";
import { env } from "../../src/config/env";
import { consumeRateLimit } from "../../src/shared/utils/rateLimiter";
import { flushRedis, closeDb } from "../helpers/db";
import { sleep } from "../helpers/socket";

const rule = { name: "test", windowSeconds: 60, max: 3 };

beforeEach(async () => {
  await flushRedis();
  env.rateLimitEnabled = true;
});
afterEach(() => {
  env.rateLimitEnabled = false;
});
afterAll(closeDb);

describe("Redis and the rate limiter (integration)", () => {
  it("can reach the test Redis", async () => {
    expect(await redis.ping()).toBe("PONG");
  });

  it("allows requests up to the limit, then blocks", async () => {
    const results = [];
    for (let i = 0; i < 4; i++) {
      results.push(await consumeRateLimit(rule, "a"));
    }

    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results.map((r) => r.remaining)).toEqual([2, 1, 0, 0]);
    expect(results[3].retryAfterSeconds).toBeGreaterThan(0);
  });

  it("counts different people separately", async () => {
    for (let i = 0; i < 3; i++) {
      await consumeRateLimit(rule, "a");
    }

    const blocked = await consumeRateLimit(rule, "a");
    const other = await consumeRateLimit(rule, "b");

    expect(blocked.allowed).toBe(false);
    expect(other.allowed).toBe(true);
  });

  it("always sets an expiry, so counters cannot live forever", async () => {
    await consumeRateLimit(rule, "a");

    const msLeft = await redis.pttl("rl:test:a");

    expect(msLeft).toBeGreaterThan(0);
    expect(msLeft).toBeLessThanOrEqual(60_000);
  });

  it("starts a fresh window after the old one expires", async () => {
    const shortRule = { name: "short", windowSeconds: 1, max: 1 };

    expect((await consumeRateLimit(shortRule, "a")).allowed).toBe(true);
    expect((await consumeRateLimit(shortRule, "a")).allowed).toBe(false);

    await sleep(1200);

    expect((await consumeRateLimit(shortRule, "a")).allowed).toBe(true);
  });
});
