import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";
import { startServer } from "../helpers/server";
import { makeClient } from "../helpers/http";
import { truncateAllTables, flushRedis, closeDb } from "../helpers/db";
import {
  createCompany,
  createAgent,
  createGuest,
  startConversation,
} from "../helpers/factories";
import {
  connectSocket,
  closeAllSockets,
  emitWithAck,
  waitForEvent,
  listen,
  sleep,
} from "../helpers/socket";
import type { SocketServerOptions } from "../../src/realtime/socket.server";

// Every test starts its own server(s). Several servers listening in one process
// would each announce the same event, so none is shared between tests.
const servers: Array<Awaited<ReturnType<typeof startServer>>> = [];
async function start(options?: SocketServerOptions) {
  const server = await startServer(options);
  servers.push(server);
  return server;
}

beforeEach(async () => {
  await truncateAllTables();
  await flushRedis();
});
afterEach(async () => {
  closeAllSockets();
  for (const server of servers.splice(0)) {
    await server.close();
  }
});
afterAll(closeDb);

describe("System: live support", () => {
  it("a customer and an agent chat live, from first message to closed conversation", async () => {
    const server = await start();
    const api = makeClient(server.baseUrl);
    const acme = await createCompany("Acme Inc", "admin@acme.com");
    const agent = await createAgent(acme.adminToken, "agent@acme.com");
    const alice = await createGuest(acme.widgetKey, "Alice");
    const agentSocket = await connectSocket(server.baseUrl, agent.token);
    const aliceSocket = await connectSocket(server.baseUrl, alice.token);

    // 1. Alice opens a chat; the agent's dashboard hears about it instantly
    const newConversation = waitForEvent(agentSocket, "conversation:new");
    const started = await api("POST", "/api/conversations", {
      token: alice.token,
    });
    const conversationId = started.body.conversation.id as string;
    expect((await newConversation).id).toBe(conversationId);

    // 2. Both join the conversation (join first, then load history)
    expect(
      (await emitWithAck(aliceSocket, "conversation:join", { conversationId }))
        .ok,
    ).toBe(true);
    expect(
      (await emitWithAck(agentSocket, "conversation:join", { conversationId }))
        .ok,
    ).toBe(true);

    // 3. Alice asks; the agent receives it live
    const question = waitForEvent(agentSocket, "message:new");
    await emitWithAck(aliceSocket, "message:send", {
      conversationId,
      content: "Where is my order?",
    });
    expect(await question).toMatchObject({
      content: "Where is my order?",
      senderType: "customer",
    });

    // 4. The agent takes the chat; Alice sees it change
    const assigned = waitForEvent(aliceSocket, "conversation:updated");
    const assignRes = await api(
      "POST",
      `/api/conversations/${conversationId}/assign`,
      { token: agent.token },
    );
    expect(assignRes.status).toBe(200);
    expect((await assigned).assignedAgentId).toBe(agent.id);

    // 5. The agent starts typing; Alice sees the indicator
    const typing = waitForEvent(aliceSocket, "typing");
    agentSocket.emit("typing", { conversationId, isTyping: true });
    expect(await typing).toMatchObject({
      userId: agent.id,
      role: "agent",
      isTyping: true,
    });

    // 6. The agent replies; Alice receives it live
    const answer = waitForEvent(aliceSocket, "message:new");
    await emitWithAck(agentSocket, "message:send", {
      conversationId,
      content: "It ships tomorrow.",
    });
    expect(await answer).toMatchObject({
      content: "It ships tomorrow.",
      senderType: "agent",
    });

    // 7. The agent closes the chat; Alice is told
    const closed = waitForEvent(aliceSocket, "conversation:updated");
    await api("POST", `/api/conversations/${conversationId}/close`, {
      token: agent.token,
    });
    expect((await closed).status).toBe("closed");

    // 8. No more messages after closing
    const late = await emitWithAck(aliceSocket, "message:send", {
      conversationId,
      content: "Thanks!",
    });
    expect(late).toEqual({ ok: false, error: "This conversation is closed" });

    // 9. Everything is saved in the database
    const history = await api(
      "GET",
      `/api/conversations/${conversationId}/messages`,
      { token: alice.token },
    );
    expect(
      history.body.messages.map((m: { senderType: string }) => m.senderType),
    ).toEqual(["customer", "agent"]);
  });

  it("delivers live events across two server copies through Redis", async () => {
    const serverA = await start();
    // Imitates a separate process: its own app announcements never fire here,
    // so anything its client hears must have travelled through Redis.
    const serverB = await start({ listenToAppEvents: false });
    await sleep(200); // let both Redis adapters finish subscribing
    const acme = await createCompany("Acme Inc", "admin@acme.com");
    const agent = await createAgent(acme.adminToken, "agent@acme.com");
    const alice = await createGuest(acme.widgetKey, "Alice");
    const conversationId = await startConversation(alice.token);
    const aliceSocket = await connectSocket(serverA.baseUrl, alice.token);
    const agentSocket = await connectSocket(serverB.baseUrl, agent.token); // the OTHER server
    await emitWithAck(aliceSocket, "conversation:join", { conversationId });
    await emitWithAck(agentSocket, "conversation:join", { conversationId });
    const heard = listen(agentSocket, ["message:new"]);

    const ack = await emitWithAck(aliceSocket, "message:send", {
      conversationId,
      content: "Hello from server A",
    });
    await sleep(500);

    expect(ack.ok).toBe(true);
    expect(heard).toHaveLength(1); // exactly once, not zero and not twice
    expect(heard[0].data).toMatchObject({ content: "Hello from server A" });
  });

  it("keeps two companies separate in real time", async () => {
    const server = await start();
    const api = makeClient(server.baseUrl);
    const acme = await createCompany("Acme Inc", "admin@acme.com");
    const agent = await createAgent(acme.adminToken, "agent@acme.com");
    const alice = await createGuest(acme.widgetKey, "Alice");
    const globex = await createCompany("Globex", "admin@globex.com");
    const globexSocket = await connectSocket(server.baseUrl, globex.adminToken);
    const globexHeard = listen(globexSocket, [
      "conversation:new",
      "conversation:updated",
      "message:new",
      "typing",
    ]);
    const agentSocket = await connectSocket(server.baseUrl, agent.token);
    const aliceSocket = await connectSocket(server.baseUrl, alice.token);

    const started = waitForEvent(agentSocket, "conversation:new"); // Acme's agent does hear it
    const created = await api("POST", "/api/conversations", {
      token: alice.token,
    });
    const conversationId = created.body.conversation.id as string;
    await started;
    await emitWithAck(aliceSocket, "conversation:join", { conversationId });
    const message = waitForEvent(agentSocket, "message:new");
    await emitWithAck(aliceSocket, "message:send", {
      conversationId,
      content: "Acme secret",
    });
    await message;
    await api("POST", `/api/conversations/${conversationId}/close`, {
      token: agent.token,
    });
    await sleep(300);

    expect(globexHeard).toEqual([]);
  });

  it("a customer who was offline catches up from the database", async () => {
    const server = await start();
    const api = makeClient(server.baseUrl);
    const acme = await createCompany("Acme Inc", "admin@acme.com");
    const agent = await createAgent(acme.adminToken, "agent@acme.com");
    const alice = await createGuest(acme.widgetKey, "Alice");
    const conversationId = await startConversation(alice.token);

    // The agent replies while Alice is not connected
    const reply = await api(
      "POST",
      `/api/conversations/${conversationId}/messages`,
      {
        token: agent.token,
        body: { content: "We shipped it today." },
      },
    );
    expect(reply.status).toBe(201);

    // Alice comes online: join first, then load the history
    const aliceSocket = await connectSocket(server.baseUrl, alice.token);
    expect(
      (await emitWithAck(aliceSocket, "conversation:join", { conversationId }))
        .ok,
    ).toBe(true);
    const history = await api(
      "GET",
      `/api/conversations/${conversationId}/messages`,
      {
        token: alice.token,
      },
    );

    expect(
      history.body.messages.map((m: { content: string }) => m.content),
    ).toEqual(["We shipped it today."]);
  });
});
