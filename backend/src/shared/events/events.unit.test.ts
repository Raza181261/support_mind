import { describe, it, expect, vi } from "vitest";
import { events } from "./events";

const conversation = {
  id: "c1",
  status: "open" as const,
  customerId: "u1",
  assignedAgentId: null,
  createdAt: new Date(),
};
const payload = { tenantId: "t1", conversation };

describe("event bus (unit)", () => {
  it("delivers the payload to a listener", () => {
    const listener = vi.fn();
    const stop = events.on("conversation.created", listener);

    events.emit("conversation.created", payload);

    expect(listener).toHaveBeenCalledWith(payload);
    stop();
  });

  it("stops delivering after the listener is removed", () => {
    const listener = vi.fn();
    const stop = events.on("conversation.created", listener);
    stop();

    events.emit("conversation.created", payload);

    expect(listener).not.toHaveBeenCalled();
  });

  it("delivers to every listener of the same event", () => {
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = events.on("conversation.updated", first);
    const stopSecond = events.on("conversation.updated", second);

    events.emit("conversation.updated", payload);

    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
    stopFirst();
    stopSecond();
  });

  it("survives a failing listener: the others still run and the caller is not hurt", () => {
    const errorLog = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const broken = vi.fn(() => {
      throw new Error("boom");
    });
    const healthy = vi.fn();
    const stopBroken = events.on("conversation.created", broken);
    const stopHealthy = events.on("conversation.created", healthy);

    expect(() => events.emit("conversation.created", payload)).not.toThrow();

    expect(healthy).toHaveBeenCalledOnce();
    stopBroken();
    stopHealthy();
    errorLog.mockRestore();
  });
});
