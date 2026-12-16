import { describe, it, expect, vi } from "vitest";
import type { Socket } from "socket.io";
import { authenticateSocket } from "./socket.auth";
import { signAccessToken } from "../features/auth/tokens";

function fakeSocket(token?: unknown) {
  return {
    handshake: { auth: token === undefined ? {} : { token } },
    data: {},
  } as unknown as Socket;
}

describe("authenticateSocket (unit)", () => {
  it("refuses a connection without a token", () => {
    const next = vi.fn();

    authenticateSocket(fakeSocket(), next);

    expect(next.mock.calls[0][0].message).toBe("Authentication required");
  });

  it("refuses a garbage token", () => {
    const next = vi.fn();

    authenticateSocket(fakeSocket("not-a-real-token"), next);

    expect(next.mock.calls[0][0].message).toBe("Invalid or expired token");
  });

  it("refuses an account that belongs to no company", () => {
    const token = signAccessToken({
      sub: "u1",
      tenantId: null,
      role: "super_admin",
    });
    const next = vi.fn();

    authenticateSocket(fakeSocket(token), next);

    expect(next.mock.calls[0][0].message).toBe(
      "This account is not linked to a company",
    );
  });

  it("accepts a valid token and remembers who it is and when it expires", () => {
    const payload = { sub: "u1", tenantId: "t1", role: "agent" as const };
    const socket = fakeSocket(signAccessToken(payload));
    const next = vi.fn();

    authenticateSocket(socket, next);

    expect(next).toHaveBeenCalledWith();
    expect(socket.data.auth).toEqual(payload);
    expect(socket.data.expiresAt).toBeGreaterThan(Date.now());
  });
});
