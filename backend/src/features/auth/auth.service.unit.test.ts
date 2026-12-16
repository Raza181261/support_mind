import { describe, it, expect, vi, beforeEach } from "vitest";
import * as repo from "./auth.repository";
import { registerTenant, login, refresh, logout } from "./auth.service";
import { hashPassword } from "./password";
import { hashRefreshToken } from "./tokens";
import { AppError } from "../../shared/errors/AppError";
import type { UserRecord } from "./auth.types";

vi.mock("./auth.repository");
const repoMock = vi.mocked(repo);

function fakeUser(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    id: "user-1",
    tenant_id: "tenant-1",
    email: "admin@acme.com",
    password_hash: null,
    role: "admin",
    created_at: new Date(),
    ...overrides,
  };
}

const registerInput = {
  companyName: "Acme",
  email: "admin@acme.com",
  password: "Password123",
};
const inOneMinute = () => new Date(Date.now() + 60_000);

beforeEach(() => {
  vi.resetAllMocks();
});

describe("registerTenant (unit)", () => {
  it("creates the admin and returns tokens", async () => {
    repoMock.createTenantWithAdmin.mockResolvedValue(fakeUser());

    const result = await registerTenant(registerInput);

    expect(result.user).toEqual({
      id: "user-1",
      tenantId: "tenant-1",
      email: "admin@acme.com",
      role: "admin",
    });
    expect(result.accessToken).toBeTruthy();

    const storedHash = repoMock.saveRefreshToken.mock.calls[0][1];
    expect(storedHash).toBe(hashRefreshToken(result.refreshToken));
    expect(storedHash).not.toBe(result.refreshToken);
  });

  it("hashes the password before saving it", async () => {
    repoMock.createTenantWithAdmin.mockResolvedValue(fakeUser());

    await registerTenant(registerInput);

    const savedHash = repoMock.createTenantWithAdmin.mock.calls[0][2];
    expect(savedHash).not.toBe("Password123");
  });

  it("turns a duplicate email into a 409 error", async () => {
    repoMock.createTenantWithAdmin.mockRejectedValue({ code: "23505" });

    await expect(registerTenant(registerInput)).rejects.toMatchObject({
      statusCode: 409,
    });
  });
});

describe("login (unit)", () => {
  it("returns tokens for correct credentials", async () => {
    const password_hash = await hashPassword("Password123");
    repoMock.findUserByEmail.mockResolvedValue(fakeUser({ password_hash }));

    const result = await login("admin@acme.com", "Password123");

    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).toBeTruthy();
  });

  it("rejects a wrong password with 401", async () => {
    const password_hash = await hashPassword("Password123");
    repoMock.findUserByEmail.mockResolvedValue(fakeUser({ password_hash }));

    await expect(
      login("admin@acme.com", "WrongPassword"),
    ).rejects.toMatchObject({
      statusCode: 401,
      message: "Invalid email or password",
    });
  });

  it("gives the same error for an unknown email", async () => {
    repoMock.findUserByEmail.mockResolvedValue(null);

    await expect(login("nobody@x.com", "whatever")).rejects.toMatchObject({
      statusCode: 401,
      message: "Invalid email or password",
    });
  });
});

describe("refresh (unit)", () => {
  it("rotates: revokes the old token and issues a new pair", async () => {
    repoMock.findRefreshToken.mockResolvedValue({
      id: "rt-1",
      user_id: "user-1",
      expires_at: inOneMinute(),
      revoked_at: null,
    });
    repoMock.revokeRefreshToken.mockResolvedValue(true);
    repoMock.findUserById.mockResolvedValue(fakeUser());

    const result = await refresh("old-raw-token");

    expect(repoMock.revokeRefreshToken).toHaveBeenCalledWith("rt-1");
    expect(result.refreshToken).not.toBe("old-raw-token");
  });

  it("revokes every session when an already-used token is presented", async () => {
    repoMock.findRefreshToken.mockResolvedValue({
      id: "rt-1",
      user_id: "user-1",
      expires_at: inOneMinute(),
      revoked_at: new Date(),
    });

    await expect(refresh("stolen-token")).rejects.toMatchObject({
      statusCode: 401,
    });
    expect(repoMock.revokeAllUserRefreshTokens).toHaveBeenCalledWith("user-1");
  });

  it("rejects an expired refresh token", async () => {
    repoMock.findRefreshToken.mockResolvedValue({
      id: "rt-1",
      user_id: "user-1",
      expires_at: new Date(Date.now() - 1000),
      revoked_at: null,
    });

    await expect(refresh("expired-token")).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("rejects a request with no token", async () => {
    await expect(refresh(undefined)).rejects.toBeInstanceOf(AppError);
  });
});

describe("logout (unit)", () => {
  it("revokes the refresh token", async () => {
    repoMock.findRefreshToken.mockResolvedValue({
      id: "rt-1",
      user_id: "user-1",
      expires_at: inOneMinute(),
      revoked_at: null,
    });
    repoMock.revokeRefreshToken.mockResolvedValue(true);

    await logout("some-token");

    expect(repoMock.revokeRefreshToken).toHaveBeenCalledWith("rt-1");
  });

  it("does nothing when there is no token", async () => {
    await logout(undefined);

    expect(repoMock.findRefreshToken).not.toHaveBeenCalled();
  });
});
