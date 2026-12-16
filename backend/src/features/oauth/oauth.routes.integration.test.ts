import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import request from "supertest";
import app from "../../app";
import { pool } from "../../config/db";
import { env } from "../../config/env";
import { redis } from "../../config/redis";
import {
  truncateAllTables,
  flushRedis,
  closeDb,
} from "../../../tests/helpers/db";
import {
  bearer,
  createAgent,
  createCompany,
  createGuest,
} from "../../../tests/helpers/factories";
import { startFakeGoogle } from "../../../tests/helpers/fakeGoogle";
import { useFakeGoogle } from "../../../tests/helpers/useFakeGoogle";
import { challengeFor } from "./pkce";

let fake: Awaited<ReturnType<typeof startFakeGoogle>>;
let restore: () => void;

beforeAll(async () => {
  fake = await startFakeGoogle();
  restore = useFakeGoogle(fake);
});
beforeEach(async () => {
  await truncateAllTables();
  await flushRedis();
  fake.setIdentity(null);
  fake.setDeny(false);
  fake.setTamper("none");
});
afterAll(async () => {
  restore();
  await fake.close();
  await closeDb();
});

const cookies = (res: request.Response) =>
  (res.headers["set-cookie"] ?? []) as unknown as string[];
const stateCookieOf = (res: request.Response) =>
  cookies(res)
    .find((c) => c.startsWith("oauthState="))!
    .split(";")[0]
    .replace("oauthState=", "");
const refreshCookieOf = (res: request.Response) =>
  cookies(res)
    .find((c) => c.startsWith("refreshToken="))
    ?.split(";")[0];

const begin = (
  body: object,
  token?: string,
  path = "/api/auth/google/start",
) => {
  const req = request(app).post(path).send(body);
  return token ? req.set(bearer(token)) : req;
};

// Plays the person at Google: signs in as this email and returns the address Google sends the browser back to
async function approve(
  startRes: request.Response,
  email: string,
): Promise<string> {
  fake.setIdentity({ email, emailVerified: !email.startsWith("unverified") });
  const google = await fetch(startRes.body.url, { redirect: "manual" });
  const back = new URL(google.headers.get("location")!);
  return back.pathname + back.search;
}
const callback = (path: string, stateCookie?: string | null) => {
  const req = request(app).get(path);
  return stateCookie ? req.set("Cookie", `oauthState=${stateCookie}`) : req;
};
async function signIn(
  body: object,
  email: string,
  token?: string,
  path?: string,
) {
  const start = await begin(body, token, path);
  return callback(await approve(start, email), stateCookieOf(start));
}
const where = (res: request.Response) => res.headers.location;
const login = { intent: "login" };
const register = { intent: "register", companyName: "Acme Inc" };
const count = async (table: string) =>
  (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]
    .n as number;

describe("Google login routes (integration)", () => {
  it("tells the frontend whether Google login is set up", async () => {
    expect((await request(app).get("/api/auth/providers")).body).toEqual({
      google: true,
    });

    env.googleClientSecret = "";
    expect((await request(app).get("/api/auth/providers")).body).toEqual({
      google: false,
    });
    expect((await begin(login)).status).toBe(404);
    env.googleClientSecret = fake.clientSecret;
  });

  it("starts a sign-in: the right address, a PKCE challenge, and a state cookie that JavaScript cannot read", async () => {
    const res = await begin(register);

    expect(res.status).toBe(200);
    const url = new URL(res.body.url);
    expect(`${url.origin}${url.pathname}`).toBe(fake.authUrl);
    expect(url.searchParams.get("client_id")).toBe(fake.clientId);
    expect(url.searchParams.get("redirect_uri")).toBe(env.googleRedirectUri);
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");

    const state = url.searchParams.get("state")!;
    const cookie = cookies(res).find((c) => c.startsWith("oauthState="))!;
    expect(cookie).toContain(state);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toContain("Path=/api/auth/google");
    const saved = JSON.parse((await redis.get(`oauth:state:${state}`))!);
    expect(saved).toMatchObject({
      intent: "register",
      companyName: "Acme Inc",
    });
    expect(challengeFor(saved.verifier)).toBe(
      url.searchParams.get("code_challenge"),
    ); // the verifier itself stays with us

    for (const bad of [
      {},
      { intent: "register" },
      { intent: "register", companyName: "A" },
      { intent: "link" },
      { intent: "admin" },
    ]) {
      expect((await begin(bad)).status, JSON.stringify(bad)).toBe(400);
    }
  });

  it("creates a company with a Google-only admin and logs them in", async () => {
    const done = await signIn(register, "owner@example.test");

    expect(done.status).toBe(302);
    expect(where(done)).toBe(`${env.clientUrl}/dashboard`);
    expect(cookies(done).some((c) => c.startsWith("oauthState=;"))).toBe(true); // the state cookie is cleared
    const session = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", refreshCookieOf(done)!);
    expect(session.status).toBe(200);
    expect(session.body.user).toMatchObject({
      email: "owner@example.test",
      role: "admin",
    });
    const row = await pool.query(
      `SELECT u.password_hash, t.name, o.provider_user_id FROM users u
       JOIN tenants t ON t.id = u.tenant_id JOIN oauth_accounts o ON o.user_id = u.id`,
    );
    expect(row.rows).toEqual([
      {
        password_hash: null,
        name: "Acme Inc",
        provider_user_id: "fake-sub-owner@example.test",
      },
    ]);
  });

  it("logs in an already connected Google account, to the same user", async () => {
    const first = await signIn(register, "owner@example.test");
    const firstUser = (
      await request(app)
        .post("/api/auth/refresh")
        .set("Cookie", refreshCookieOf(first)!)
    ).body.user.id;

    const again = await signIn(login, "owner@example.test");

    expect(where(again)).toBe(`${env.clientUrl}/dashboard`);
    const secondUser = (
      await request(app)
        .post("/api/auth/refresh")
        .set("Cookie", refreshCookieOf(again)!)
    ).body.user.id;
    expect(secondUser).toBe(firstUser);
    expect(await count("tenants")).toBe(1);
  });

  it("does not log in a Google account nobody connected", async () => {
    const done = await signIn(login, "stranger@example.test");

    expect(where(done)).toBe(`${env.clientUrl}/login?error=not_linked`);
    expect(refreshCookieOf(done)).toBeUndefined();
    expect(await count("users")).toBe(0);
  });

  it("never attaches Google to an existing email", async () => {
    await createCompany("Acme", "admin@acme.com"); // a password account

    const done = await signIn(register, "admin@acme.com");

    expect(where(done)).toBe(`${env.clientUrl}/register?error=email_in_use`);
    expect(refreshCookieOf(done)).toBeUndefined();
    expect(await count("oauth_accounts")).toBe(0);
    expect(await count("tenants")).toBe(1);
  });

  it("lets a logged-in user connect Google, and then log in with it", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    expect(
      (await begin({}, undefined, "/api/auth/google/link-start")).status,
    ).toBe(401);

    const linked = await signIn(
      {},
      "ann@gmail.test",
      acme.adminToken,
      "/api/auth/google/link-start",
    );
    expect(where(linked)).toBe(
      `${env.clientUrl}/dashboard/account?google=linked`,
    );
    expect(refreshCookieOf(linked)).toBeUndefined(); // connecting does not start a session
    expect(
      (await request(app).get("/api/account").set(bearer(acme.adminToken))).body
        .account,
    ).toEqual({
      email: "admin@acme.com",
      role: "admin",
      hasPassword: true,
      google: { linked: true },
    });

    const viaGoogle = await signIn(login, "ann@gmail.test");
    const session = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", refreshCookieOf(viaGoogle)!);
    expect(session.body.user).toMatchObject({
      email: "admin@acme.com",
      tenantId: acme.tenantId,
    }); // the password account, not a new one
  });

  it("refuses to connect a Google account that is already connected to someone else", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    const globex = await createCompany("Globex", "admin@globex.com");
    await signIn(
      {},
      "shared@gmail.test",
      acme.adminToken,
      "/api/auth/google/link-start",
    );

    const done = await signIn(
      {},
      "shared@gmail.test",
      globex.adminToken,
      "/api/auth/google/link-start",
    );

    expect(where(done)).toBe(
      `${env.clientUrl}/dashboard/account?error=already_linked`,
    );
    expect(await count("oauth_accounts")).toBe(1);
  });

  it("only accepts the callback in the browser that started the sign-in, and only once", async () => {
    const start = await begin(login);
    const other = await begin(login);
    const path = await approve(start, "owner@example.test");
    const invalid = `${env.clientUrl}/login?error=invalid_state`;

    expect(where(await callback(path, null))).toBe(invalid); // no cookie: a link someone else sent you
    expect(where(await callback(path, stateCookieOf(other)))).toBe(invalid); // the cookie of a different sign-in
    expect(
      where(
        await callback(
          "/api/auth/google/callback?code=x&state=forged",
          "forged",
        ),
      ),
    ).toBe(invalid); // never started
    expect(where(await callback(path, stateCookieOf(start)))).toBe(
      `${env.clientUrl}/login?error=not_linked`,
    ); // the real one works (nobody is linked yet)
    expect(where(await callback(path, stateCookieOf(start)))).toBe(invalid); // and a second use is refused
  });

  it("shows a reason when the person says no at Google, or Google does not trust the email", async () => {
    fake.setDeny(true);
    const denied = await begin(login);
    const deniedPath = await approve(denied, "x@example.test");
    expect(where(await callback(deniedPath, stateCookieOf(denied)))).toBe(
      `${env.clientUrl}/login?error=access_denied`,
    );

    const deniedRegister = await begin(register);
    const deniedRegisterPath = await approve(deniedRegister, "x@example.test");
    expect(
      where(await callback(deniedRegisterPath, stateCookieOf(deniedRegister))),
    ).toBe(`${env.clientUrl}/register?error=access_denied`);

    fake.setDeny(false);
    expect(where(await signIn(register, "unverified-1@example.test"))).toBe(
      `${env.clientUrl}/register?error=email_not_verified`,
    );
    expect(await count("users")).toBe(0);
  });

  it("rejects an ID token that is wrong in any way", async () => {
    for (const tamper of ["nonce", "audience", "issuer", "expired"] as const) {
      fake.setTamper(tamper);
      const done = await signIn(login, "owner@example.test");
      expect(where(done), tamper).toBe(
        `${env.clientUrl}/login?error=invalid_token`,
      );
      expect(refreshCookieOf(done), tamper).toBeUndefined();
    }
  });

  it("keeps a Google-only account from locking itself out, and lets a password account disconnect", async () => {
    const owner = await signIn(register, "owner@example.test");
    const ownerToken = (
      await request(app)
        .post("/api/auth/refresh")
        .set("Cookie", refreshCookieOf(owner)!)
    ).body.accessToken;
    expect(
      (await request(app).get("/api/account").set(bearer(ownerToken))).body
        .account,
    ).toMatchObject({ hasPassword: false, google: { linked: true } });
    expect(
      (await request(app).delete("/api/account/google").set(bearer(ownerToken)))
        .status,
    ).toBe(409);

    const acme = await createCompany("Acme", "admin@acme.com");
    await signIn(
      {},
      "ann@gmail.test",
      acme.adminToken,
      "/api/auth/google/link-start",
    );
    expect(
      (
        await request(app)
          .delete("/api/account/google")
          .set(bearer(acme.adminToken))
      ).status,
    ).toBe(204);
    expect(
      (
        await request(app)
          .delete("/api/account/google")
          .set(bearer(acme.adminToken))
      ).status,
    ).toBe(404);
    expect(where(await signIn(login, "ann@gmail.test"))).toBe(
      `${env.clientUrl}/login?error=not_linked`,
    );
  });

  it("keeps the account endpoints for staff", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    const agent = await createAgent(acme.adminToken, "agent@acme.com");
    const guest = await createGuest(acme.widgetKey, "Alice");

    expect((await request(app).get("/api/account")).status).toBe(401);
    expect(
      (await request(app).get("/api/account").set(bearer(guest.token))).status,
    ).toBe(403);
    expect(
      (await request(app).get("/api/account").set(bearer(agent.token))).body
        .account,
    ).toMatchObject({ email: "agent@acme.com", role: "agent" });
  });
});
