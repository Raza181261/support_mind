import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { pool } from "../../src/config/db";
import { env } from "../../src/config/env";
import { startServer } from "../helpers/server";
import { truncateAllTables, flushRedis, closeDb } from "../helpers/db";
import { startFakeGoogle } from "../helpers/fakeGoogle";
import { useFakeGoogle } from "../helpers/useFakeGoogle";

let server: Awaited<ReturnType<typeof startServer>>;
let fake: Awaited<ReturnType<typeof startFakeGoogle>>;
let restore: () => void;

beforeAll(async () => {
  fake = await startFakeGoogle();
  restore = useFakeGoogle(fake);
  server = await startServer();
});
beforeEach(async () => {
  await truncateAllTables();
  await flushRedis();
});
afterAll(async () => {
  restore();
  await server.close();
  await fake.close();
  await closeDb();
});

// The whole journey over real HTTP: our server, the fake Google, and a browser's cookie handling done by hand
async function signInWithGoogle(
  body: object,
  email: string,
  options: { sendCookie?: boolean } = {},
) {
  const start = await fetch(`${server.baseUrl}/api/auth/google/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const { url } = (await start.json()) as { url: string };
  const stateCookie = start.headers
    .getSetCookie()
    .find((c) => c.startsWith("oauthState="))!
    .split(";")[0];

  fake.setIdentity({ email });
  const google = await fetch(url, { redirect: "manual" });
  const back = new URL(google.headers.get("location")!);

  return fetch(`${server.baseUrl}${back.pathname}${back.search}`, {
    redirect: "manual",
    headers: options.sendCookie === false ? {} : { Cookie: stateCookie },
  });
}
const refreshCookie = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith("refreshToken="))
    ?.split(";")[0];

describe("System: Google login", () => {
  it("sign up with Google, use the session, log out, and log in with Google again", async () => {
    const signedUp = await signInWithGoogle(
      { intent: "register", companyName: "Acme Inc" },
      "owner@example.test",
    );
    expect(signedUp.status).toBe(302);
    expect(signedUp.headers.get("location")).toBe(`${env.clientUrl}/dashboard`);

    const cookie = refreshCookie(signedUp)!;
    const session = await fetch(`${server.baseUrl}/api/auth/refresh`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    expect(session.status).toBe(200);
    const { accessToken, user } = await session.json();
    const me = await fetch(`${server.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect((await me.json()).user).toMatchObject({
      email: "owner@example.test",
      role: "admin",
    });

    const logout = await fetch(`${server.baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    expect(logout.status).toBe(204);
    expect(
      (
        await fetch(`${server.baseUrl}/api/auth/refresh`, {
          method: "POST",
          headers: { Cookie: cookie },
        })
      ).status,
    ).toBe(401);

    const again = await signInWithGoogle(
      { intent: "login" },
      "owner@example.test",
    );
    expect(again.headers.get("location")).toBe(`${env.clientUrl}/dashboard`);
    const second = await fetch(`${server.baseUrl}/api/auth/refresh`, {
      method: "POST",
      headers: { Cookie: refreshCookie(again)! },
    });
    expect((await second.json()).user.id).toBe(user.id);
  });

  // it("does nothing when the callback arrives without the cookie of the browser that started the sign-in", async () => {
  //   const res = await signInWithGoogle(
  //     { intent: "register", companyName: "Acme Inc" },
  //     "owner@example.test",
  //     { sendCookie: false },
  //   );

  //   expect(res.headers.get("location")).toBe(
  //     `${env.clientUrl}/login?error=invalid_state`,
  //   );
  //   expect(refreshCookie(res)).toBeUndefined();
  //   expect(
  //     (await pool.query("SELECT count(*)::int AS n FROM users")).rows[0].n,
  //   ).toBe(0);
  //   expect(fake.tokenRequests).toBe(0); // we did not even trade the code
  // });


  it("does nothing when the callback arrives without the cookie of the browser that started the sign-in", async () => {
  const tokenRequestsBefore = fake.tokenRequests;

  const res = await signInWithGoogle(
    { intent: "register", companyName: "Acme Inc" },
    "owner@example.test",
    { sendCookie: false },
  );

  expect(res.headers.get("location")).toBe(
    `${env.clientUrl}/login?error=invalid_state`,
  );

  expect(refreshCookie(res)).toBeUndefined();

  expect(
    (await pool.query("SELECT count(*)::int AS n FROM users")).rows[0].n,
  ).toBe(0);

  expect(fake.tokenRequests).toBe(tokenRequestsBefore);
});
});
