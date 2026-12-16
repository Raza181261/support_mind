import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  beforeEach,
  afterEach,
  afterAll,
} from "vitest";
import { pool } from "../../src/config/db";
import { startServer } from "../helpers/server";
import { truncateAllTables, closeDb } from "../helpers/db";
import {
  createAgent,
  createCompany,
  createGuest,
  sendMessage,
  startConversation,
} from "../helpers/factories";
import { fakeEmbedder, fakeVector } from "../helpers/fakeEmbedder";
import {
  closeAllSockets,
  connectSocket,
  emitWithAck,
  listen,
} from "../helpers/socket";
import { setEmbedder } from "../../src/features/knowledge/embedder";
import {
  claimSource,
  replaceChunks,
} from "../../src/features/knowledge/ingestion.repository";
import { createSource } from "../../src/features/knowledge/knowledge.repository";
import { registerAiBridge } from "../../src/features/ai/ai.bridge";
import { setSupportAgent } from "../../src/features/ai/ai.service";
import { retrieveForTenant } from "../../src/features/ai/retriever";
import { createSupportAgent } from "../../src/features/ai/support.agent";
import { startAiWorker } from "../../src/features/ai/ai.worker";

let server: Awaited<ReturnType<typeof startServer>>;

// Everything started is remembered the moment it starts, so a test that fails early
// can never leave a worker or bridge running for the next test
const stoppers: Array<() => void> = [];
const startedWorkers: Array<Promise<{ stop: () => Promise<void> }>> = [];

beforeAll(async () => {
  setEmbedder(fakeEmbedder); // the real embedder must never run in tests
  server = await startServer();
});
beforeEach(truncateAllTables);
afterEach(async () => {
  closeAllSockets();
  stoppers.splice(0).forEach((stop) => stop());
  await Promise.all(
    startedWorkers.splice(0).map(async (started) => {
      try {
        await (await started).stop();
      } catch {
        // it never managed to start, so there is nothing to stop
      }
    }),
  );
  setSupportAgent(null);
});
afterAll(async () => {
  await server.close();
  await closeDb();
});

const POLICY =
  "Items may be returned within 14 days of delivery. Items must be unused and returned in original packaging.";
const COVERED = JSON.stringify({
  intent: "question",
  answer: "You can return items within 14 days of delivery.",
  used_passages: [1],
  confidence: 0.9,
  escalate: false,
  summary: "Asks about the return window",
  priority: "low",
});
const UNCOVERED = JSON.stringify({
  intent: "question",
  answer: "",
  used_passages: [],
  confidence: 0.1,
  escalate: true,
  summary: "Asks about the weather",
  priority: "medium",
});

// Real retrieval over real vectors, but the model's answer is fixed
async function startAssistant(modelAnswer: string) {
  setSupportAgent(
    createSupportAgent({
      retrieve: retrieveForTenant,
      ask: async () => modelAnswer,
    }),
  );
  stoppers.push(registerAiBridge());
  const started = startAiWorker();
  startedWorkers.push(started);
  await started;
}

async function seedKnowledge(tenantId: string) {
  const source = await createSource(
    tenantId,
    {
      filename: "returns.txt",
      mimeType: "text/plain",
      sizeBytes: POLICY.length,
    },
    Buffer.from(POLICY),
  );
  await claimSource(source.id);
  await replaceChunks(source.id, tenantId, [
    { content: POLICY, embedding: fakeVector(POLICY) },
  ]);
}

type Heard = Array<{ event: string; data: any }>;
const wait = (check: () => void) =>
  vi.waitFor(check, { timeout: 25_000, interval: 300 });

describe("System: the AI assistant (needs Kafka running)", () => {
  it(
    "answers a customer question from the knowledge base, live, with a citation",
    { timeout: 40_000 },
    async () => {
      const acme = await createCompany("Acme Inc", "admin@acme.test");
      await seedKnowledge(acme.tenantId);
      await startAssistant(COVERED);
      const alice = await createGuest(acme.widgetKey, "Alice");
      const conversationId = await startConversation(alice.token);
      const visitor = await connectSocket(server.baseUrl, alice.token);
      await emitWithAck(visitor, "conversation:join", { conversationId });
      const heard: Heard = listen(visitor, ["message:new"]);

      await sendMessage(
        alice.token,
        conversationId,
        "Can items be returned within 14 days of delivery?",
      );

      await wait(() =>
        expect(heard.some((h) => h.data.senderType === "ai")).toBe(true),
      );
      const reply = heard.find((h) => h.data.senderType === "ai")!.data;
      expect(reply.content).toBe(
        "You can return items within 14 days of delivery.",
      );
      expect(reply.citations[0]).toMatchObject({ title: "returns.txt" });
      expect(
        (await pool.query("SELECT count(*)::int AS n FROM tickets")).rows[0].n,
      ).toBe(0);
    },
  );

  it(
    "hands a question it cannot answer to the agents, with a ticket",
    { timeout: 40_000 },
    async () => {
      const acme = await createCompany("Acme Inc", "admin@acme.test");
      await seedKnowledge(acme.tenantId);
      const agent = await createAgent(acme.adminToken, "agent@acme.test");
      await startAssistant(UNCOVERED);
      const alice = await createGuest(acme.widgetKey, "Alice");
      const conversationId = await startConversation(alice.token);
      const agentSocket = await connectSocket(server.baseUrl, agent.token);
      const agentHeard: Heard = listen(agentSocket, ["conversation:updated"]);
      const visitor = await connectSocket(server.baseUrl, alice.token);
      await emitWithAck(visitor, "conversation:join", { conversationId });
      const visitorHeard: Heard = listen(visitor, ["message:new"]);

      await sendMessage(
        alice.token,
        conversationId,
        "What is the weather in Lahore today?",
      );

      await wait(() =>
        expect(agentHeard.some((h) => h.data.status === "escalated")).toBe(
          true,
        ),
      );
      await wait(() =>
        expect(visitorHeard.some((h) => h.data.senderType === "ai")).toBe(true),
      );
      expect(
        visitorHeard.find((h) => h.data.senderType === "ai")!.data.content,
      ).toMatch(/support agent/);
      const tickets = await pool.query(
        "SELECT reason, status, tenant_id FROM tickets",
      );
      expect(tickets.rows).toEqual([
        { reason: "no_knowledge", status: "open", tenant_id: acme.tenantId },
      ]);
    },
  );
});
