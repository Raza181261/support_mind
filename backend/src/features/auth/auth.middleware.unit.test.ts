import { describe, it, expect, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { authenticate, authorize } from "./auth.middleware";
import { signAccessToken } from "./tokens";

type Middleware = (req: Request, res: Response, next: NextFunction) => void;

function run(middleware: Middleware, req: Partial<Request>) {
  const next = vi.fn();
  middleware(req as Request, {} as Response, next);
  return next;
}

describe("authenticate (unit)", () => {
  it("rejects a request with no Authorization header", () => {
    const next = run(authenticate, { headers: {} });
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 401 });
  });

  it("rejects a garbage token", () => {
    const next = run(authenticate, {
      headers: { authorization: "Bearer not-a-real-token" },
    });
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 401 });
  });

  it("accepts a valid token and attaches req.auth", () => {
    const payload = { sub: "u1", tenantId: "t1", role: "agent" as const };
    const req: Partial<Request> = {
      headers: { authorization: `Bearer ${signAccessToken(payload)}` },
    };

    const next = run(authenticate, req);

    expect(next).toHaveBeenCalledWith();
    expect(req.auth).toEqual(payload);
  });
});

describe("authorize (unit)", () => {
  const asRole = (
    role: "customer" | "agent" | "admin" | "super_admin",
  ): Partial<Request> => ({
    auth: { sub: "u1", tenantId: "t1", role },
  });

  it("lets an allowed role through", () => {
    const next = run(authorize("admin", "super_admin"), asRole("admin"));
    expect(next).toHaveBeenCalledWith();
  });

  it("blocks a role that is not allowed with 403", () => {
    const next = run(authorize("admin", "super_admin"), asRole("customer"));
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 403 });
  });

  it("returns 401 when nobody is authenticated", () => {
    const next = run(authorize("admin"), {});
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 401 });
  });
});
