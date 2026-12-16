import { describe, it, expect, vi, beforeEach } from "vitest";
import * as repo from "./users.repository";
import { createStaffUser, listStaff, deleteStaffUser } from "./users.service";
import type { AccessTokenPayload } from "../auth/auth.types";

vi.mock("./users.repository");
const repoMock = vi.mocked(repo);

const admin: AccessTokenPayload = {
  sub: "admin-1",
  tenantId: "tenant-1",
  role: "admin",
};
const input = {
  email: "agent@acme.com",
  password: "Password123",
  role: "agent" as const,
};
const row = {
  id: "user-2",
  tenant_id: "tenant-1",
  email: "agent@acme.com",
  role: "agent" as const,
  created_at: new Date("2026-01-01"),
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("createStaffUser (unit)", () => {
  it("creates the user in the admin’s own company with a hashed password", async () => {
    repoMock.createStaffUser.mockResolvedValue(row);

    const user = await createStaffUser(admin, input);

    expect(user).toEqual({
      id: "user-2",
      tenantId: "tenant-1",
      email: "agent@acme.com",
      role: "agent",
      createdAt: row.created_at,
    });
    const [tenantId, , passwordHash, role] =
      repoMock.createStaffUser.mock.calls[0];
    expect(tenantId).toBe("tenant-1");
    expect(passwordHash).not.toBe("Password123");
    expect(role).toBe("agent");
  });

  it("turns a duplicate email into a 409", async () => {
    repoMock.createStaffUser.mockRejectedValue({ code: "23505" });

    await expect(createStaffUser(admin, input)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it("refuses an account that has no company", async () => {
    const orphan: AccessTokenPayload = {
      sub: "x",
      tenantId: null,
      role: "admin",
    };

    await expect(createStaffUser(orphan, input)).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(repoMock.createStaffUser).not.toHaveBeenCalled();
  });
});

describe("listStaff (unit)", () => {
  it("lists only the admin’s own company", async () => {
    repoMock.listStaff.mockResolvedValue([row]);

    const users = await listStaff(admin);

    expect(repoMock.listStaff).toHaveBeenCalledWith("tenant-1");
    expect(users).toHaveLength(1);
  });
});

describe("deleteStaffUser (unit)", () => {
  it("blocks deleting yourself without touching the database", async () => {
    await expect(deleteStaffUser(admin, "admin-1")).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(repoMock.deleteStaffUser).not.toHaveBeenCalled();
  });

  it("answers 404 when nothing was deleted", async () => {
    repoMock.deleteStaffUser.mockResolvedValue(false);

    await expect(deleteStaffUser(admin, "user-2")).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("deletes within the admin’s own company", async () => {
    repoMock.deleteStaffUser.mockResolvedValue(true);

    await deleteStaffUser(admin, "user-2");

    expect(repoMock.deleteStaffUser).toHaveBeenCalledWith("tenant-1", "user-2");
  });
});
