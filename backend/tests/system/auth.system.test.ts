import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import jwt from "jsonwebtoken";
import { startServer } from "../helpers/server";
import { truncateAllTables, closeDb } from "../helpers/db";

let server: Awaited<ReturnType<typeof startServer>>;

beforeAll(async () => {
  server = await startServer();
});
beforeEach(truncateAllTables);
afterAll(async () => {
  await server.close();
  await closeDb();
});

const company = {
  companyName: "Acme Inc",
  email: "admin@acme.com",
  password: "Password123",
};

function post(path: string, body?: unknown, cookie?: string) {
  return fetch(`${server.baseUrl}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function getMe(token?: string) {
  return fetch(`${server.baseUrl}/api/auth/me`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

function cookieFrom(res: Response): string {
  const cookie = res.headers
    .getSetCookie()
    .find((c) => c.startsWith("refreshToken="));
  if (!cookie) throw new Error("No refresh cookie in the response");
  return cookie.split(";")[0];
}

describe("System: authentication journey", () => {
  it("sign up, use the API, log out, and the session is dead", async () => {
    const reg = await post("/api/auth/register-tenant", company);
    expect(reg.status).toBe(201);
    const { accessToken } = await reg.json();
    const cookie = cookieFrom(reg);

    const me = await getMe(accessToken);
    expect(me.status).toBe(200);
    expect((await me.json()).user.email).toBe("admin@acme.com");

    const out = await post("/api/auth/logout", undefined, cookie);
    expect(out.status).toBe(204);

    const refreshed = await post("/api/auth/refresh", undefined, cookie);
    expect(refreshed.status).toBe(401);
  });

  it("log in later, refresh the session, and use the new access token", async () => {
    await post("/api/auth/register-tenant", company);

    const login = await post("/api/auth/login", {
      email: company.email,
      password: company.password,
    });
    expect(login.status).toBe(200);

    const refreshed = await post(
      "/api/auth/refresh",
      undefined,
      cookieFrom(login),
    );
    expect(refreshed.status).toBe(200);
    const { accessToken } = await refreshed.json();

    const me = await getMe(accessToken);
    expect(me.status).toBe(200);
  });

  it("protects /me from missing and forged tokens", async () => {
    expect((await getMe()).status).toBe(401);

    const forged = jwt.sign(
      { sub: "x", tenantId: null, role: "super_admin" },
      "attacker-secret-attacker-secret-1234",
    );
    expect((await getMe(forged)).status).toBe(401);
  });
});
