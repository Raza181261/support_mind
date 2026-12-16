import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { startServer } from "../helpers/server";
import { makeClient } from "../helpers/http";
import { truncateAllTables, closeDb } from "../helpers/db";

let server: Awaited<ReturnType<typeof startServer>>;
let api: ReturnType<typeof makeClient>;

beforeAll(async () => {
  server = await startServer();
  api = makeClient(server.baseUrl);
});
beforeEach(truncateAllTables);
afterAll(async () => {
  await server.close();
  await closeDb();
});

async function signUpCompany(name: string, email: string) {
  const reg = await api("POST", "/api/auth/register-tenant", {
    body: { companyName: name, email, password: "Password123" },
  });
  expect(reg.status).toBe(201);
  const adminToken = reg.body.accessToken as string;

  const tenant = await api("GET", "/api/tenant", { token: adminToken });
  expect(tenant.status).toBe(200);

  return { adminToken, widgetKey: tenant.body.tenant.widgetKey as string };
}

async function openChat(widgetKey: string, name: string) {
  const session = await api("POST", "/api/widget/session", {
    body: { widgetKey, name },
  });
  expect(session.status).toBe(201);
  const token = session.body.accessToken as string;

  const conversation = await api("POST", "/api/conversations", { token });
  expect(conversation.status).toBe(201);

  return { token, conversationId: conversation.body.conversation.id as string };
}

describe("System: customer support flow", () => {
  it("a visitor gets help from a human agent, from sign-up to closed chat", async () => {
    const acme = await signUpCompany("Acme Inc", "admin@acme.com");

    const created = await api("POST", "/api/users", {
      token: acme.adminToken,
      body: { email: "agent@acme.com", password: "Password123", role: "agent" },
    });
    expect(created.status).toBe(201);
    const login = await api("POST", "/api/auth/login", {
      body: { email: "agent@acme.com", password: "Password123" },
    });
    expect(login.status).toBe(200);
    const agentToken = login.body.accessToken as string;

    const chat = await openChat(acme.widgetKey, "Alice");
    const path = `/api/conversations/${chat.conversationId}`;

    const question = await api("POST", `${path}/messages`, {
      token: chat.token,
      body: { content: "Where is my order?" },
    });
    expect(question.status).toBe(201);

    const queue = await api("GET", "/api/conversations?status=open", {
      token: agentToken,
    });
    expect(queue.body.conversations.map((c: { id: string }) => c.id)).toContain(
      chat.conversationId,
    );

    const assigned = await api("POST", `${path}/assign`, { token: agentToken });
    expect(assigned.status).toBe(200);
    expect(assigned.body.conversation.assignedAgentId).toBe(
      created.body.user.id,
    );

    const reply = await api("POST", `${path}/messages`, {
      token: agentToken,
      body: { content: "It ships tomorrow." },
    });
    expect(reply.status).toBe(201);

    const history = await api("GET", `${path}/messages`, { token: chat.token });
    expect(
      history.body.messages.map((m: { senderType: string }) => m.senderType),
    ).toEqual(["customer", "agent"]);

    const closed = await api("POST", `${path}/close`, { token: agentToken });
    expect(closed.status).toBe(200);
    expect(closed.body.conversation.status).toBe("closed");

    const late = await api("POST", `${path}/messages`, {
      token: chat.token,
      body: { content: "Thanks!" },
    });
    expect(late.status).toBe(409);
  });

  it("keeps two companies completely separate", async () => {
    const acme = await signUpCompany("Acme Inc", "admin@acme.com");
    const globex = await signUpCompany("Globex", "admin@globex.com");
    const chat = await openChat(acme.widgetKey, "Alice");
    const path = `/api/conversations/${chat.conversationId}`;

    const list = await api("GET", "/api/conversations", {
      token: globex.adminToken,
    });
    expect(list.body.conversations).toEqual([]);

    const read = await api("GET", path, { token: globex.adminToken });
    expect(read.status).toBe(404);

    const spy = await api("GET", `${path}/messages`, {
      token: globex.adminToken,
    });
    expect(spy.status).toBe(404);

    const staff = await api("GET", "/api/users", { token: globex.adminToken });
    expect(staff.body.users.map((u: { email: string }) => u.email)).toEqual([
      "admin@globex.com",
    ]);
  });

  it("keeps visitors out of staff areas", async () => {
    const acme = await signUpCompany("Acme Inc", "admin@acme.com");
    const chat = await openChat(acme.widgetKey, "Alice");

    const forbidden: Array<[string, string]> = [
      ["GET", "/api/users"],
      ["POST", "/api/users"],
      ["GET", "/api/tenant"],
    ];
    for (const [method, path] of forbidden) {
      const res = await api(method, path, { token: chat.token });
      expect(res.status, `${method} ${path}`).toBe(403);
    }
  });
});
