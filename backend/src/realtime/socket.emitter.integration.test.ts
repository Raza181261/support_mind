import { Emitter } from "@socket.io/redis-emitter";
import {
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterEach,
  afterAll,
} from "vitest";
import { redis } from "../config/redis";
import { events } from "../shared/events/events";
import { startServer } from "../../tests/helpers/server";
import { truncateAllTables, flushRedis, closeDb } from "../../tests/helpers/db";
import {
  createAgent,
  createCompany,
  createGuest,
  startConversation,
} from "../../tests/helpers/factories";
import {
  closeAllSockets,
  connectSocket,
  emitWithAck,
  listen,
  sleep,
  waitForEvent,
} from "../../tests/helpers/socket";
import { registerBroadcasts } from "./socket.broadcast";

let server: Awaited<ReturnType<typeof startServer>>;
let stop: () => void;

beforeAll(async () => {
  // Sockets and the Redis adapter, but deaf to this process's own events: like an API container
  server = await startServer({ listenToAppEvents: false });
  await sleep(200); // let the adapter finish subscribing
});
beforeEach(async () => {
  await truncateAllTables();
  await flushRedis();
  // The worker's side: no sockets here, only an emitter that publishes through Redis
  stop = registerBroadcasts(new Emitter(redis));
});
afterEach(() => {
  stop();
  closeAllSockets();
});
afterAll(async () => {
  await server.close();
  await closeDb();
});

const message = (conversationId: string) => ({
  id: "m1",
  conversationId,
  senderType: "ai" as const,
  content: "Within 14 days.",
  citations: null,
  createdAt: new Date(),
});

describe("worker-to-browser delivery through Redis (integration)", () => {
  it("reaches the people connected to the API, when the event happens in another process", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    const agent = await createAgent(acme.adminToken, "agent@acme.com");
    const alice = await createGuest(acme.widgetKey, "Alice");
    const conversationId = await startConversation(alice.token);
    const agentSocket = await connectSocket(server.baseUrl, agent.token);
    const visitor = await connectSocket(server.baseUrl, alice.token);
    await emitWithAck(visitor, "conversation:join", { conversationId });

    const visitorHears = waitForEvent(visitor, "message:new");
    const agentHears = waitForEvent(agentSocket, "message:new");
    const ticketHeard = waitForEvent(agentSocket, "ticket:new");
    events.emit("message.created", {
      tenantId: acme.tenantId,
      message: message(conversationId),
    });
    events.emit("ticket.created", {
      tenantId: acme.tenantId,
      ticket: {
        id: "tk1",
        conversationId,
        customerId: null,
        status: "open",
        priority: "high",
        reason: "no_knowledge",
        summary: "x",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

    expect(await visitorHears).toMatchObject({
      content: "Within 14 days.",
      senderType: "ai",
    });
    expect(await agentHears).toMatchObject({ content: "Within 14 days." });
    expect(await ticketHeard).toMatchObject({ id: "tk1" });
  });

  it("keeps other companies and other conversations out", async () => {
    const acme = await createCompany("Acme", "admin@acme.com");
    const globex = await createCompany("Globex", "admin@globex.com");
    const alice = await createGuest(acme.widgetKey, "Alice");
    const bob = await createGuest(acme.widgetKey, "Bob");
    const aliceChat = await startConversation(alice.token);
    const globexSocket = await connectSocket(server.baseUrl, globex.adminToken);
    const bobSocket = await connectSocket(server.baseUrl, bob.token);
    const aliceSocket = await connectSocket(server.baseUrl, alice.token);
    await emitWithAck(aliceSocket, "conversation:join", {
      conversationId: aliceChat,
    });
    const globexHeard = listen(globexSocket, ["message:new", "ticket:new"]);
    const bobHeard = listen(bobSocket, ["message:new"]);

    const aliceHears = waitForEvent(aliceSocket, "message:new");
    events.emit("message.created", {
      tenantId: acme.tenantId,
      message: message(aliceChat),
    });
    await aliceHears;
    await sleep(200);

    expect(globexHeard).toEqual([]);
    expect(bobHeard).toEqual([]);
  });
});
