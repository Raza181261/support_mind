import { describe, it, expect, beforeEach, afterAll } from "vitest";
import request from "supertest";
import app from "../../app";
import { pool } from "../../config/db";
import { truncateAllTables, closeDb } from "../../../tests/helpers/db";

type Res = request.Response;

const company = {
  companyName: "Acme Inc",
  email: "admin@acme.com",
  password: "Password123",
};

function refreshCookie(res: Res): string {
  const cookies = (res.headers["set-cookie"] ?? []) as unknown as string[];
  const cookie = cookies.find((c) => c.startsWith("refreshToken="));
  if (!cookie) throw new Error("No refresh cookie in the response");
  return cookie.split(";")[0];
}

const register = () =>
  request(app).post("/api/auth/register-tenant").send(company);
const refreshWith = (cookie: string) =>
  request(app).post("/api/auth/refresh").set("Cookie", cookie);

beforeEach(truncateAllTables);
afterAll(closeDb);

describe("POST /api/auth/register-tenant (integration)", () => {
  it("creates the company, returns an access token and an httpOnly cookie", async () => {
    const res = await register();

    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.user).toMatchObject({
      email: "admin@acme.com",
      role: "admin",
    });
    expect(res.body.refreshToken).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain("Password123");

    const cookie = (res.headers["set-cookie"] as unknown as string[])[0];
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Path=/api/auth");
  });

  it("stores a bcrypt hash, never the plain password", async () => {
    await register();

    const r = await pool.query(
      "SELECT password_hash FROM users WHERE email = $1",
      [company.email],
    );
    expect(r.rows[0].password_hash).toMatch(/^\$2[aby]\$/);
  });

  it("links the admin to the new tenant", async () => {
    await register();

    const r = await pool.query(
      `SELECT u.role, t.name FROM users u JOIN tenants t ON t.id = u.tenant_id WHERE u.email = $1`,
      [company.email],
    );
    expect(r.rows[0]).toEqual({ role: "admin", name: "Acme Inc" });
  });

  it("rejects a duplicate email and leaves no orphan tenant", async () => {
    await register();

    const res = await request(app)
      .post("/api/auth/register-tenant")
      .send({ ...company, companyName: "Other Co" });

    expect(res.status).toBe(409);
    const tenants = await pool.query("SELECT count(*)::int AS n FROM tenants");
    expect(tenants.rows[0].n).toBe(1);
  });

  it("rejects invalid input with a list of problems", async () => {
    const res = await request(app)
      .post("/api/auth/register-tenant")
      .send({ companyName: "A", email: "not-an-email", password: "short" });

    expect(res.status).toBe(400);
    const fields = res.body.errors.map((e: { field: string }) => e.field);
    expect(fields).toEqual(
      expect.arrayContaining(["companyName", "email", "password"]),
    );
  });
});

describe("POST /api/auth/login (integration)", () => {
  it("logs in with correct credentials", async () => {
    await register();

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: company.email, password: company.password });

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(refreshCookie(res)).toContain("refreshToken=");
  });

  it("rejects a wrong password", async () => {
    await register();

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: company.email, password: "WrongPassword1" });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Invalid email or password");
  });

  it("gives the same answer for an unknown email", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@acme.com", password: "Password123" });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Invalid email or password");
  });
});

describe("GET /api/auth/me (integration)", () => {
  it("returns the current user for a valid token", async () => {
    const reg = await register();

    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${reg.body.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe("admin@acme.com");
  });

  it("rejects a request without a token", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });
});

describe("POST /api/auth/refresh and /logout (integration)", () => {
  it("issues a new access token and rotates the refresh cookie", async () => {
    const reg = await register();
    const oldCookie = refreshCookie(reg);

    const res = await refreshWith(oldCookie);

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(refreshCookie(res)).not.toBe(oldCookie);
  });

  it("detects reuse of an old token and revokes the whole chain", async () => {
    const reg = await register();
    const oldCookie = refreshCookie(reg);

    const first = await refreshWith(oldCookie);
    const newCookie = refreshCookie(first);

    const reuse = await refreshWith(oldCookie);
    expect(reuse.status).toBe(401);

    const afterReuse = await refreshWith(newCookie);
    expect(afterReuse.status).toBe(401);
  });

  it("rejects a refresh request with no cookie", async () => {
    const res = await request(app).post("/api/auth/refresh");
    expect(res.status).toBe(401);
  });

  it("logout revokes the refresh token", async () => {
    const reg = await register();
    const cookie = refreshCookie(reg);

    const out = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", cookie);
    expect(out.status).toBe(204);

    const res = await refreshWith(cookie);
    expect(res.status).toBe(401);
  });
});
