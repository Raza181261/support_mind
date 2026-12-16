import { describe, it, expect, beforeEach, afterAll } from "vitest";
import request from "supertest";
import app from "../../app";
import { pool } from "../../config/db";
import { truncateAllTables, closeDb } from "../../../tests/helpers/db";
import {
  createCompany,
  createGuest,
  bearer,
} from "../../../tests/helpers/factories";

beforeEach(truncateAllTables);
afterAll(closeDb);

describe("POST /api/widget/session (integration)", () => {
  it("creates an anonymous customer for the company that owns the key", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");

    const res = await request(app)
      .post("/api/widget/session")
      .send({ widgetKey: acme.widgetKey, name: "Alice" });

    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.user).toMatchObject({
      role: "customer",
      email: null,
      tenantId: acme.tenantId,
    });

    const row = await pool.query(
      "SELECT role, name, tenant_id, password_hash FROM users WHERE id = $1",
      [res.body.user.id],
    );
    expect(row.rows[0]).toEqual({
      role: "customer",
      name: "Alice",
      tenant_id: acme.tenantId,
      password_hash: null,
    });
  });

  it("rejects an unknown widget key", async () => {
    const res = await request(app)
      .post("/api/widget/session")
      .send({ widgetKey: "does-not-exist" });
    expect(res.status).toBe(404);
  });

  it("rejects a request without a widget key", async () => {
    const res = await request(app).post("/api/widget/session").send({});
    expect(res.status).toBe(400);
  });

  it("gives the guest no staff powers", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    const guest = await createGuest(acme.widgetKey, "Alice");

    const res = await request(app).get("/api/users").set(bearer(guest.token));

    expect(res.status).toBe(403);
  });
});
