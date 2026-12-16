import { describe, it, expect } from "vitest";
import jwt from "jsonwebtoken";
import { env } from "../../config/env";
import {
  signAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashRefreshToken,
} from "./tokens";

const payload = { sub: "user-1", tenantId: "tenant-1", role: "admin" as const };

describe("access tokens (unit)", () => {
  it("signs a token and verifies it back to the same payload", () => {
    const token = signAccessToken(payload);
    expect(verifyAccessToken(token)).toEqual(payload);
  });

  it("rejects a token signed with a different secret", () => {
    const forged = jwt.sign(payload, "another-secret-another-secret-12345");
    expect(() => verifyAccessToken(forged)).toThrow();
  });

  it("rejects an expired token", () => {
    const expired = jwt.sign(
      { ...payload, exp: Math.floor(Date.now() / 1000) - 10 },
      env.jwtAccessSecret,
    );
    expect(() => verifyAccessToken(expired)).toThrow(/expired/);
  });
});

describe("refresh tokens (unit)", () => {
  it("generates a different random token each time", () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();
    expect(a.token).not.toBe(b.token);
    expect(a.token.length).toBeGreaterThanOrEqual(64);
  });

  it("keeps only a hash of the token for storage", () => {
    const { token, tokenHash } = generateRefreshToken();
    expect(tokenHash).not.toBe(token);
    expect(hashRefreshToken(token)).toBe(tokenHash);
  });

  it("sets the expiry in the future", () => {
    const { expiresAt } = generateRefreshToken();
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now());
  });
});
