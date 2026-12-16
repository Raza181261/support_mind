import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import { authenticate, authorize } from "./auth.middleware";
import { signAccessToken } from "./tokens";
import { errorHandler } from "../../shared/middleware/errorHandler";

// A tiny app with one admin-only route, to prove the guards work through real HTTP
const testApp = express();
testApp.get(
  "/admin-only",
  authenticate,
  authorize("admin", "super_admin"),
  (_req, res) => {
    res.json({ ok: true });
  },
);
testApp.use(errorHandler);

const tokenFor = (role: "customer" | "agent" | "admin" | "super_admin") =>
  signAccessToken({ sub: "u1", tenantId: "t1", role });

describe("role-based access (integration)", () => {
  it("lets an admin in", async () => {
    const res = await request(testApp)
      .get("/admin-only")
      .set("Authorization", `Bearer ${tokenFor("admin")}`);
    expect(res.status).toBe(200);
  });

  it("forbids a customer with 403", async () => {
    const res = await request(testApp)
      .get("/admin-only")
      .set("Authorization", `Bearer ${tokenFor("customer")}`);
    expect(res.status).toBe(403);
  });

  it("rejects a request with no token with 401", async () => {
    const res = await request(testApp).get("/admin-only");
    expect(res.status).toBe(401);
  });
});
