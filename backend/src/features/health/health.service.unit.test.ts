import { describe, it, expect, vi, beforeEach } from "vitest";
import { checkHealth } from "./health.service";
import * as repository from "./health.repository";

vi.mock("./health.repository");

describe("checkHealth (unit)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns ok when the database responds", async () => {
    const fakeTime = new Date("2026-01-01T00:00:00Z");
    vi.mocked(repository.getDatabaseTime).mockResolvedValue(fakeTime);

    const result = await checkHealth();

    expect(result).toEqual({
      status: "ok",
      database: "connected",
      dbTime: fakeTime,
    });
    expect(repository.getDatabaseTime).toHaveBeenCalledOnce();
  });

  it("throws when the database fails", async () => {
    vi.mocked(repository.getDatabaseTime).mockRejectedValue(
      new Error("db down"),
    );

    await expect(checkHealth()).rejects.toThrow("db down");
  });
});
