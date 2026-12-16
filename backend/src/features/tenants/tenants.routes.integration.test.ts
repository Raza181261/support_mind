import { describe, it, expect, beforeEach, afterAll } from "vitest";
import request from "supertest";
import app from "../../app";
import { truncateAllTables, closeDb } from "../../../tests/helpers/db";
import {
  createCompany,
  createAgent,
  bearer,
} from "../../../tests/helpers/factories";

beforeEach(truncateAllTables);
afterAll(closeDb);

describe("GET /api/tenant (integration)", () => {
  it("returns the company and its widget key to an admin", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");

    const res = await request(app)
      .get("/api/tenant")
      .set(bearer(acme.adminToken));

    expect(res.status).toBe(200);
    expect(res.body.tenant).toMatchObject({
      id: acme.tenantId,
      name: "Acme",
      plan: "free",
    });
    expect(res.body.tenant.widgetKey).toMatch(/^[0-9a-f]{32}$/);
  });

  it("gives every company a different key", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    const globex = await createCompany("Globex", "admin@globex.com");

    expect(acme.widgetKey).not.toBe(globex.widgetKey);
  });

  it("forbids agents", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    const agent = await createAgent(acme.adminToken, "agent@acme.com");

    const res = await request(app).get("/api/tenant").set(bearer(agent.token));

    expect(res.status).toBe(403);
  });

  it("requires a token", async () => {
    const res = await request(app).get("/api/tenant");
    expect(res.status).toBe(401);
  });
});
