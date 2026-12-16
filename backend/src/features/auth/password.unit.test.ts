import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("password hashing (unit)", () => {
  it("does not keep the plain password in the hash", async () => {
    const hashed = await hashPassword("Secret123!");
    expect(hashed).not.toContain("Secret123!");
  });

  it("verifies the correct password", async () => {
    const hashed = await hashPassword("Secret123!");
    expect(await verifyPassword("Secret123!", hashed)).toBe(true);
  });

  it("rejects a wrong password", async () => {
    const hashed = await hashPassword("Secret123!");
    expect(await verifyPassword("WrongPassword", hashed)).toBe(false);
  });

  it("gives different hashes for the same password (random salt)", async () => {
    const a = await hashPassword("Secret123!");
    const b = await hashPassword("Secret123!");
    expect(a).not.toBe(b);
  });
});
