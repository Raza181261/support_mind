import { describe, it, expect } from "vitest";
import { isUuid } from "./uuid";
import { requireTenantId } from "./tenant";
import { isUniqueViolation } from "./dbErrors";

describe("isUuid (unit)", () => {
  it("accepts a real UUID", () => {
    expect(isUuid("3f2b8c1e-5d4a-4e7b-9a10-2c6d8e0f1a23")).toBe(true);
  });

  it("rejects anything else", () => {
    for (const value of ["not-a-uuid", "", "123", undefined, null, 42]) {
      expect(isUuid(value)).toBe(false);
    }
  });
});

describe("requireTenantId (unit)", () => {
  it("returns the tenant id from the token", () => {
    expect(requireTenantId({ sub: "u1", tenantId: "t1", role: "admin" })).toBe(
      "t1",
    );
  });

  it("throws when the account has no company", () => {
    expect(() =>
      requireTenantId({ sub: "u1", tenantId: null, role: "super_admin" }),
    ).toThrow(/not linked to a company/);
  });
});

describe("isUniqueViolation (unit)", () => {
  it("recognizes PostgreSQL error 23505 only", () => {
    expect(isUniqueViolation({ code: "23505" })).toBe(true);
    expect(isUniqueViolation({ code: "23503" })).toBe(false);
    expect(isUniqueViolation(new Error("boom"))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});
