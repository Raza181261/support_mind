import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";
import request from "supertest";
import app from "../../src/app";
import { env } from "../../src/config/env";
import { truncateAllTables, flushRedis, closeDb } from "../helpers/db";
import {
  createCompany,
  createGuest,
  startConversation,
  sendMessage,
  bearer,
} from "../helpers/factories";

beforeEach(async () => {
  await truncateAllTables();
  await flushRedis();
  env.rateLimitEnabled = true;
});
afterEach(() => {
  env.rateLimitEnabled = false;
});
afterAll(closeDb);

const login = (email: string, password: string) =>
  request(app).post("/api/auth/login").send({ email, password });

describe("login rate limit (integration)", () => {
  it("blocks further attempts after too many tries and says when to retry", async () => {
    await createCompany("Acme", "admin@acme.com");

    for (let i = 0; i < 10; i++) {
      expect((await login("admin@acme.com", "WrongPassword1")).status).toBe(
        401,
      );
    }
    const blocked = await login("admin@acme.com", "WrongPassword1");

    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("blocks even the correct password once the limit is reached", async () => {
    await createCompany("Acme", "admin@acme.com");
    for (let i = 0; i < 10; i++) {
      await login("admin@acme.com", "WrongPassword1");
    }

    const res = await login("admin@acme.com", "Password123");

    expect(res.status).toBe(429);
  });

  it("counts each email separately", async () => {
    await createCompany("Acme", "admin@acme.com");
    for (let i = 0; i < 10; i++) {
      await login("admin@acme.com", "WrongPassword1");
    }

    const other = await login("someone@else.com", "WrongPassword1");

    expect(other.status).toBe(401);
  });
});

describe("other rate limits (integration)", () => {
  it("limits company sign-ups from one address", async () => {
    const signUp = () =>
      request(app).post("/api/auth/register-tenant").send({});

    for (let i = 0; i < 10; i++) {
      expect((await signUp()).status).toBe(400);
    }

    expect((await signUp()).status).toBe(429);
  });

  it("limits guest sessions from one address", async () => {
    const open = () =>
      request(app).post("/api/widget/session").send({ widgetKey: "nope" });

    for (let i = 0; i < 30; i++) {
      expect((await open()).status).toBe(404);
    }

    expect((await open()).status).toBe(429);
  });

  it("limits how fast one user can send messages, without affecting others", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    const alice = await createGuest(acme.widgetKey, "Alice");
    const bob = await createGuest(acme.widgetKey, "Bob");
    const aliceChat = await startConversation(alice.token);
    const bobChat = await startConversation(bob.token);

    for (let i = 0; i < 20; i++) {
      await sendMessage(alice.token, aliceChat, `message ${i}`);
    }
    const blocked = await request(app)
      .post(`/api/conversations/${aliceChat}/messages`)
      .set(bearer(alice.token))
      .send({ content: "one more" });

    expect(blocked.status).toBe(429);
    await sendMessage(bob.token, bobChat, "Bob is fine"); // Bob is not affected
  });
});
