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
  sendMessage,
  bearer,
} from "../../../tests/helpers/factories";

// Acme: one admin, one agent, two customers. Globex: a separate company.
async function setup() {
  const acme = await createCompany("Acme", "admin@acme.com");
  const agent = await createAgent(acme.adminToken, "agent@acme.com");
  const alice = await createGuest(acme.widgetKey, "Alice");
  const bob = await createGuest(acme.widgetKey, "Bob");
  const globex = await createCompany("Globex", "admin@globex.com");
  return { acme, agent, alice, bob, globex };
}

const messagesPath = (id: string) => `/api/conversations/${id}/messages`;

beforeEach(truncateAllTables);
afterAll(closeDb);

describe("starting a conversation (integration)", () => {
  it("lets a customer start one", async () => {
    const { alice } = await setup();

    const res = await request(app)
      .post("/api/conversations")
      .set(bearer(alice.token));

    expect(res.status).toBe(201);
    expect(res.body.conversation).toMatchObject({
      status: "open",
      customerId: alice.id,
      assignedAgentId: null,
    });
  });

  it("does not let staff start one", async () => {
    const { agent } = await setup();

    const res = await request(app)
      .post("/api/conversations")
      .set(bearer(agent.token));

    expect(res.status).toBe(403);
  });

  it("requires a token", async () => {
    const res = await request(app).post("/api/conversations");
    expect(res.status).toBe(401);
  });
});

describe("messages (integration)", () => {
  it("stores a customer message with the sender set by the server", async () => {
    const { alice } = await setup();
    const id = await startConversation(alice.token);

    const res = await request(app)
      .post(messagesPath(id))
      .set(bearer(alice.token))
      .send({ content: "  Where is my order?  ", senderType: "agent" });

    expect(res.status).toBe(201);
    expect(res.body.message).toMatchObject({
      senderType: "customer",
      content: "Where is my order?",
      conversationId: id,
    });
  });

  it('stores an agent reply as sender "agent"', async () => {
    const { alice, agent } = await setup();
    const id = await startConversation(alice.token);

    const res = await request(app)
      .post(messagesPath(id))
      .set(bearer(agent.token))
      .send({ content: "Let me check that." });

    expect(res.status).toBe(201);
    expect(res.body.message.senderType).toBe("agent");
  });

  it("lists messages oldest first", async () => {
    const { alice, agent } = await setup();
    const id = await startConversation(alice.token);
    await sendMessage(alice.token, id, "first");
    await sendMessage(agent.token, id, "second");
    await sendMessage(alice.token, id, "third");

    const res = await request(app)
      .get(messagesPath(id))
      .set(bearer(alice.token));

    expect(res.status).toBe(200);
    expect(
      res.body.messages.map((m: { content: string }) => m.content),
    ).toEqual(["first", "second", "third"]);
  });

  it("returns only the latest messages when a limit is given", async () => {
    const { alice, agent } = await setup();
    const id = await startConversation(alice.token);
    await sendMessage(alice.token, id, "first");
    await sendMessage(agent.token, id, "second");
    await sendMessage(alice.token, id, "third");

    const res = await request(app)
      .get(`${messagesPath(id)}?limit=2`)
      .set(bearer(alice.token));

    expect(
      res.body.messages.map((m: { content: string }) => m.content),
    ).toEqual(["second", "third"]);
  });

  it("rejects empty and oversized messages", async () => {
    const { alice } = await setup();
    const id = await startConversation(alice.token);

    const empty = await request(app)
      .post(messagesPath(id))
      .set(bearer(alice.token))
      .send({ content: "   " });
    const huge = await request(app)
      .post(messagesPath(id))
      .set(bearer(alice.token))
      .send({ content: "x".repeat(4001) });

    expect(empty.status).toBe(400);
    expect(huge.status).toBe(400);
  });

  it("rejects messages on a closed conversation", async () => {
    const { alice, agent } = await setup();
    const id = await startConversation(alice.token);
    await request(app)
      .post(`/api/conversations/${id}/close`)
      .set(bearer(agent.token));

    const res = await request(app)
      .post(messagesPath(id))
      .set(bearer(alice.token))
      .send({ content: "Hello?" });

    expect(res.status).toBe(409);
  });
});

describe("who can see what (integration)", () => {
  it("shows a customer only their own conversations", async () => {
    const { alice, bob } = await setup();
    const aliceConv = await startConversation(alice.token);
    await startConversation(bob.token);

    const res = await request(app)
      .get("/api/conversations")
      .set(bearer(alice.token));

    expect(res.body.conversations).toHaveLength(1);
    expect(res.body.conversations[0].id).toBe(aliceConv);
  });

  it("shows staff every conversation of their company, filterable by status", async () => {
    const { alice, bob, agent } = await setup();
    const aliceConv = await startConversation(alice.token);
    const bobConv = await startConversation(bob.token);
    await request(app)
      .post(`/api/conversations/${aliceConv}/close`)
      .set(bearer(agent.token));

    const all = await request(app)
      .get("/api/conversations")
      .set(bearer(agent.token));
    const closed = await request(app)
      .get("/api/conversations?status=closed")
      .set(bearer(agent.token));
    const open = await request(app)
      .get("/api/conversations?status=open")
      .set(bearer(agent.token));

    expect(all.body.conversations).toHaveLength(2);
    expect(closed.body.conversations.map((c: { id: string }) => c.id)).toEqual([
      aliceConv,
    ]);
    expect(open.body.conversations.map((c: { id: string }) => c.id)).toEqual([
      bobConv,
    ]);
  });

  it("hides a customer’s conversation from other customers", async () => {
    const { alice, bob } = await setup();
    const id = await startConversation(alice.token);
    await sendMessage(alice.token, id, "private question");

    const read = await request(app)
      .get(`/api/conversations/${id}`)
      .set(bearer(bob.token));
    const messages = await request(app)
      .get(messagesPath(id))
      .set(bearer(bob.token));
    const write = await request(app)
      .post(messagesPath(id))
      .set(bearer(bob.token))
      .send({ content: "hi" });

    expect(read.status).toBe(404);
    expect(messages.status).toBe(404);
    expect(write.status).toBe(404);
  });

  it("hides everything from other companies", async () => {
    const { alice, globex } = await setup();
    const id = await startConversation(alice.token);

    const list = await request(app)
      .get("/api/conversations")
      .set(bearer(globex.adminToken));
    expect(list.body.conversations).toEqual([]);

    const probes: Array<["get" | "post", string]> = [
      ["get", `/api/conversations/${id}`],
      ["get", messagesPath(id)],
      ["post", messagesPath(id)],
      ["post", `/api/conversations/${id}/assign`],
      ["post", `/api/conversations/${id}/close`],
    ];
    for (const [method, path] of probes) {
      const call = request(app)[method](path).set(bearer(globex.adminToken));
      const res = await (method === "post"
        ? call.send({ content: "hi" })
        : call);
      expect(res.status, `${method} ${path}`).toBe(404);
    }

    const r = await pool.query(
      "SELECT status, assigned_agent_id FROM conversations WHERE id = $1",
      [id],
    );
    expect(r.rows[0]).toEqual({ status: "open", assigned_agent_id: null });
    const msgs = await pool.query(
      "SELECT count(*)::int AS n FROM messages WHERE conversation_id = $1",
      [id],
    );
    expect(msgs.rows[0].n).toBe(0);
  });

  it("answers 404 for malformed ids and 400 for bad filters", async () => {
    const { agent } = await setup();

    const badId = await request(app)
      .get("/api/conversations/not-a-uuid")
      .set(bearer(agent.token));
    const badMessagesId = await request(app)
      .get("/api/conversations/123/messages")
      .set(bearer(agent.token));
    const badStatus = await request(app)
      .get("/api/conversations?status=weird")
      .set(bearer(agent.token));
    const badLimit = await request(app)
      .get("/api/conversations?limit=0")
      .set(bearer(agent.token));

    expect(badId.status).toBe(404);
    expect(badMessagesId.status).toBe(404);
    expect(badStatus.status).toBe(400);
    expect(badLimit.status).toBe(400);
  });
});

describe("assigning and closing (integration)", () => {
  it("lets an agent assign a conversation to themselves, but not a customer", async () => {
    const { alice, agent } = await setup();
    const id = await startConversation(alice.token);

    const byCustomer = await request(app)
      .post(`/api/conversations/${id}/assign`)
      .set(bearer(alice.token));
    const byAgent = await request(app)
      .post(`/api/conversations/${id}/assign`)
      .set(bearer(agent.token));

    expect(byCustomer.status).toBe(403);
    expect(byAgent.status).toBe(200);
    expect(byAgent.body.conversation.assignedAgentId).toBe(agent.id);
  });

  it("lets staff close a conversation, closing twice is harmless, customers cannot", async () => {
    const { alice, agent } = await setup();
    const id = await startConversation(alice.token);

    const byCustomer = await request(app)
      .post(`/api/conversations/${id}/close`)
      .set(bearer(alice.token));
    const first = await request(app)
      .post(`/api/conversations/${id}/close`)
      .set(bearer(agent.token));
    const second = await request(app)
      .post(`/api/conversations/${id}/close`)
      .set(bearer(agent.token));

    expect(byCustomer.status).toBe(403);
    expect(first.status).toBe(200);
    expect(first.body.conversation.status).toBe("closed");
    expect(second.status).toBe(200);
    expect(second.body.conversation.status).toBe("closed");
  });
});
