import { describe, it, expect, beforeEach, afterAll } from "vitest";
import request from "supertest";
import app from "../../app";
import { pool } from "../../config/db";
import { truncateAllTables, closeDb } from "../../../tests/helpers/db";
import {
  createCompany,
  createAgent,
  createGuest,
  startConversation,
  bearer,
} from "../../../tests/helpers/factories";

const newAgent = (email: string) => ({
  email,
  password: "Password123",
  role: "agent",
});

beforeEach(truncateAllTables);
afterAll(closeDb);

describe("POST /api/users (integration)", () => {
  it("lets an admin create an agent who can then log in", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");

    const res = await request(app)
      .post("/api/users")
      .set(bearer(acme.adminToken))
      .send(newAgent("agent@acme.com"));

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      email: "agent@acme.com",
      role: "agent",
      tenantId: acme.tenantId,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "agent@acme.com", password: "Password123" });
    expect(login.status).toBe(200);
    expect(login.body.user.role).toBe("agent");
  });

  it("stores a bcrypt hash, never the plain password", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    await request(app)
      .post("/api/users")
      .set(bearer(acme.adminToken))
      .send(newAgent("agent@acme.com"));

    const r = await pool.query(
      "SELECT password_hash FROM users WHERE email = $1",
      ["agent@acme.com"],
    );
    expect(r.rows[0].password_hash).toMatch(/^\$2[aby]\$/);
  });

  it("rejects a duplicate email", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    await request(app)
      .post("/api/users")
      .set(bearer(acme.adminToken))
      .send(newAgent("agent@acme.com"));

    const res = await request(app)
      .post("/api/users")
      .set(bearer(acme.adminToken))
      .send(newAgent("agent@acme.com"));

    expect(res.status).toBe(409);
  });

  it("rejects any role other than agent or admin", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");

    const res = await request(app)
      .post("/api/users")
      .set(bearer(acme.adminToken))
      .send({
        email: "boss@acme.com",
        password: "Password123",
        role: "super_admin",
      });

    expect(res.status).toBe(400);
  });

  it("forbids agents from creating users", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    const agent = await createAgent(acme.adminToken, "agent@acme.com");

    const res = await request(app)
      .post("/api/users")
      .set(bearer(agent.token))
      .send(newAgent("another@acme.com"));

    expect(res.status).toBe(403);
  });
});

describe("GET /api/users (integration)", () => {
  it("lists only the staff of the admin’s own company", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    await createAgent(acme.adminToken, "agent@acme.com");
    await createCompany("Globex", "admin@globex.com");

    const res = await request(app)
      .get("/api/users")
      .set(bearer(acme.adminToken));

    const emails = res.body.users.map((u: { email: string }) => u.email).sort();
    expect(emails).toEqual(["admin@acme.com", "agent@acme.com"]);
  });
});

describe("DELETE /api/users/:id (integration)", () => {
  it("removes an agent, who can then no longer log in", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    const agent = await createAgent(acme.adminToken, "agent@acme.com");

    const res = await request(app)
      .delete(`/api/users/${agent.id}`)
      .set(bearer(acme.adminToken));
    expect(res.status).toBe(204);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "agent@acme.com", password: "Password123" });
    expect(login.status).toBe(401);
  });

  it("does not let an admin delete themselves", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");

    const res = await request(app)
      .delete(`/api/users/${acme.adminId}`)
      .set(bearer(acme.adminToken));

    expect(res.status).toBe(400);
  });

  it("cannot touch a user of another company", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    const globex = await createCompany("Globex", "admin@globex.com");
    const globexAgent = await createAgent(
      globex.adminToken,
      "agent@globex.com",
    );

    const res = await request(app)
      .delete(`/api/users/${globexAgent.id}`)
      .set(bearer(acme.adminToken));

    expect(res.status).toBe(404);
    const r = await pool.query(
      "SELECT count(*)::int AS n FROM users WHERE id = $1",
      [globexAgent.id],
    );
    expect(r.rows[0].n).toBe(1);
  });

  it("answers 404 for a malformed id", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");

    const res = await request(app)
      .delete("/api/users/not-a-uuid")
      .set(bearer(acme.adminToken));

    expect(res.status).toBe(404);
  });

  it("keeps the conversations of a deleted agent, now unassigned", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    const agent = await createAgent(acme.adminToken, "agent@acme.com");
    const alice = await createGuest(acme.widgetKey, "Alice");
    const conversationId = await startConversation(alice.token);
    await request(app)
      .post(`/api/conversations/${conversationId}/assign`)
      .set(bearer(agent.token));

    await request(app)
      .delete(`/api/users/${agent.id}`)
      .set(bearer(acme.adminToken))
      .expect(204);

    const r = await pool.query(
      "SELECT assigned_agent_id FROM conversations WHERE id = $1",
      [conversationId],
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].assigned_agent_id).toBeNull();
  });
});
