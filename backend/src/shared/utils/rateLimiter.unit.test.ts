import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { redis } from "../../config/redis";
import { env } from "../../config/env";
import { consumeRateLimit } from "./rateLimiter";

vi.mock("../../config/redis", () => ({ redis: { multi: vi.fn() } }));

const rule = { name: "login", windowSeconds: 900, max: 5 };

// Imitates Redis answering the 3 steps: SET, INCR (the counter), PTTL (ms left)
function redisReplies(count: number, ttlMs: number) {
  const chain = {
    set: vi.fn().mockReturnThis(),
    incr: vi.fn().mockReturnThis(),
    pttl: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue([
      [null, "OK"],
      [null, count],
      [null, ttlMs],
    ]),
  };
  vi.mocked(redis.multi).mockReturnValue(chain as never);
  return chain;
}

beforeEach(() => {
  vi.resetAllMocks();
  env.rateLimitEnabled = true;
});
afterEach(() => {
  env.rateLimitEnabled = false;
});

describe("consumeRateLimit (unit)", () => {
  it("allows a request that is under the limit", async () => {
    redisReplies(3, 800_000);

    const result = await consumeRateLimit(rule, "a");

    expect(result).toEqual({
      allowed: true,
      remaining: 2,
      retryAfterSeconds: 0,
    });
  });

  it("still allows the request that reaches the limit exactly", async () => {
    redisReplies(5, 800_000);

    const result = await consumeRateLimit(rule, "a");

    expect(result).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterSeconds: 0,
    });
  });

  it("blocks a request over the limit and says how long to wait", async () => {
    redisReplies(6, 4_200);

    const result = await consumeRateLimit(rule, "a");

    expect(result).toEqual({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 5,
    });
  });

  it("builds the Redis key from the rule and the identifier", async () => {
    const chain = redisReplies(1, 900_000);

    await consumeRateLimit(rule, "1.2.3.4");

    expect(chain.set).toHaveBeenCalledWith(
      "rl:login:1.2.3.4",
      0,
      "PX",
      900_000,
      "NX",
    );
  });

  it("lets the request through when Redis is down", async () => {
    const errorLog = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const chain = redisReplies(1, 1);
    chain.exec.mockRejectedValue(new Error("Redis down"));

    const result = await consumeRateLimit(rule, "a");

    expect(result.allowed).toBe(true);
    errorLog.mockRestore();
  });

  it("does not touch Redis when rate limiting is switched off", async () => {
    env.rateLimitEnabled = false;

    const result = await consumeRateLimit(rule, "a");

    expect(result.allowed).toBe(true);
    expect(redis.multi).not.toHaveBeenCalled();
  });
});
