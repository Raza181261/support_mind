import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request, Response } from "express";
import { rateLimit, byIpAndEmail, byUser } from "./rateLimit";
import { consumeRateLimit } from "../utils/rateLimiter";

vi.mock("../utils/rateLimiter", () => ({ consumeRateLimit: vi.fn() }));

const rule = { name: "test", windowSeconds: 60, max: 3 };

beforeEach(() => {
  vi.resetAllMocks();
});

describe("rateLimit middleware (unit)", () => {
  it("lets the request continue when it is allowed", async () => {
    vi.mocked(consumeRateLimit).mockResolvedValue({
      allowed: true,
      remaining: 2,
      retryAfterSeconds: 0,
    });
    const next = vi.fn();

    await rateLimit(rule)({ ip: "1.2.3.4" } as Request, {} as Response, next);

    expect(next).toHaveBeenCalledWith();
  });

  it("answers 429 with a Retry-After header when it is blocked", async () => {
    vi.mocked(consumeRateLimit).mockResolvedValue({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 30,
    });
    const res = { setHeader: vi.fn() } as unknown as Response;
    const next = vi.fn();

    await rateLimit(rule)({ ip: "1.2.3.4" } as Request, res, next);

    expect(res.setHeader).toHaveBeenCalledWith("Retry-After", "30");
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 429 });
  });

  it("counts login attempts per address and email, ignoring letter case", async () => {
    vi.mocked(consumeRateLimit).mockResolvedValue({
      allowed: true,
      remaining: 2,
      retryAfterSeconds: 0,
    });
    const req = { ip: "1.2.3.4", body: { email: "Admin@Acme.com" } } as Request;

    await rateLimit(rule, byIpAndEmail)(req, {} as Response, vi.fn());

    expect(consumeRateLimit).toHaveBeenCalledWith(
      rule,
      "1.2.3.4:admin@acme.com",
    );
  });

  it("counts per user when logged in, and per address otherwise", () => {
    expect(byUser({ auth: { sub: "user-1" }, ip: "1.2.3.4" } as Request)).toBe(
      "user-1",
    );
    expect(byUser({ ip: "1.2.3.4" } as Request)).toBe("1.2.3.4");
  });
});
