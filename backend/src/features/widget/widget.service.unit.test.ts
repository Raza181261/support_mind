import { describe, it, expect, vi, beforeEach } from "vitest";
import jwt from "jsonwebtoken";
import * as repo from "./widget.repository";
import { createGuestSession } from "./widget.service";
import { verifyAccessToken } from "../auth/tokens";
import { env } from "../../config/env";

vi.mock("./widget.repository");
const repoMock = vi.mocked(repo);

beforeEach(() => {
  vi.resetAllMocks();
});

describe("createGuestSession (unit)", () => {
  it("rejects an unknown widget key and creates nobody", async () => {
    repoMock.findTenantIdByWidgetKey.mockResolvedValue(null);

    await expect(
      createGuestSession({ widgetKey: "nope" }),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(repoMock.createGuestCustomer).not.toHaveBeenCalled();
  });

  it("creates a customer tied to the company that owns the key", async () => {
    repoMock.findTenantIdByWidgetKey.mockResolvedValue("tenant-1");
    repoMock.createGuestCustomer.mockResolvedValue({ id: "guest-1" });

    const result = await createGuestSession({
      widgetKey: "key",
      name: "Alice",
    });

    expect(result.user).toEqual({
      id: "guest-1",
      tenantId: "tenant-1",
      email: null,
      role: "customer",
    });
    expect(verifyAccessToken(result.accessToken)).toEqual({
      sub: "guest-1",
      tenantId: "tenant-1",
      role: "customer",
    });
    expect(repoMock.createGuestCustomer).toHaveBeenCalledWith(
      "tenant-1",
      "Alice",
    );
  });

  it("stores a missing or empty name as null", async () => {
    repoMock.findTenantIdByWidgetKey.mockResolvedValue("tenant-1");
    repoMock.createGuestCustomer.mockResolvedValue({ id: "guest-1" });

    await createGuestSession({ widgetKey: "key", name: "" });

    expect(repoMock.createGuestCustomer).toHaveBeenCalledWith("tenant-1", null);
  });

  it("gives guests a longer-lived token than a normal login", async () => {
    repoMock.findTenantIdByWidgetKey.mockResolvedValue("tenant-1");
    repoMock.createGuestCustomer.mockResolvedValue({ id: "guest-1" });

    const { accessToken } = await createGuestSession({ widgetKey: "key" });

    const decoded = jwt.decode(accessToken) as { exp: number; iat: number };
    expect(decoded.exp - decoded.iat).toBe(env.guestTokenTtlSeconds);
    expect(env.guestTokenTtlSeconds).toBeGreaterThan(env.accessTokenTtlSeconds);
  });
});
