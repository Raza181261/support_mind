import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as repo from "./conversations.repository";
import {
  startConversation,
  sendMessage,
  assignToMe,
  closeConversation,
} from "./conversations.service";
import { events } from "../../shared/events/events";
import type { AccessTokenPayload } from "../auth/auth.types";
import type { ConversationRecord, MessageRecord } from "./conversations.types";

vi.mock("./conversations.repository");
const repoMock = vi.mocked(repo);

const customer: AccessTokenPayload = {
  sub: "cust-1",
  tenantId: "tenant-1",
  role: "customer",
};
const agent: AccessTokenPayload = {
  sub: "agent-1",
  tenantId: "tenant-1",
  role: "agent",
};

const conversationRow = (
  overrides: Partial<ConversationRecord> = {},
): ConversationRecord => ({
  id: "conv-1",
  tenant_id: "tenant-1",
  customer_id: "cust-1",
  assigned_agent_id: null,
  status: "open",
  created_at: new Date(),
  ...overrides,
});

const messageRow = (): MessageRecord => ({
  id: "msg-1",
  conversation_id: "conv-1",
  sender_type: "customer",
  content: "hello",
  citations: null,
  created_at: new Date(),
});

// Writes down every announcement made while a test runs
let log: Array<{ event: string; payload: any }> = [];
let stops: Array<() => void> = [];

beforeEach(() => {
  vi.resetAllMocks();
  log = [];
  stops = [
    events.on("conversation.created", (payload) =>
      log.push({ event: "conversation.created", payload }),
    ),
    events.on("conversation.updated", (payload) =>
      log.push({ event: "conversation.updated", payload }),
    ),
    events.on("message.created", (payload) =>
      log.push({ event: "message.created", payload }),
    ),
  ];
});
afterEach(() => {
  stops.forEach((stop) => stop());
});

describe("conversation announcements (unit)", () => {
  it("announces a new conversation with its company", async () => {
    repoMock.createConversation.mockResolvedValue(conversationRow());

    await startConversation(customer);

    expect(log).toHaveLength(1);
    expect(log[0].event).toBe("conversation.created");
    expect(log[0].payload).toMatchObject({
      tenantId: "tenant-1",
      conversation: { id: "conv-1" },
    });
  });

  it("announces a saved message with its company", async () => {
    repoMock.findConversation.mockResolvedValue(conversationRow());
    repoMock.insertMessage.mockResolvedValue(messageRow());

    await sendMessage(customer, "conv-1", "hello");

    expect(log).toHaveLength(1);
    expect(log[0].event).toBe("message.created");
    expect(log[0].payload).toMatchObject({
      tenantId: "tenant-1",
      message: { id: "msg-1", content: "hello", conversationId: "conv-1" },
    });
  });

  it("announces an assignment", async () => {
    repoMock.findConversation.mockResolvedValue(conversationRow());
    repoMock.assignConversation.mockResolvedValue(
      conversationRow({ assigned_agent_id: "agent-1" }),
    );

    await assignToMe(agent, "conv-1");

    expect(log[0].event).toBe("conversation.updated");
    expect(log[0].payload.conversation.assignedAgentId).toBe("agent-1");
  });

  it("announces a closed conversation", async () => {
    repoMock.findConversation.mockResolvedValue(conversationRow());
    repoMock.closeConversation.mockResolvedValue(
      conversationRow({ status: "closed" }),
    );

    await closeConversation(agent, "conv-1");

    expect(log[0].event).toBe("conversation.updated");
    expect(log[0].payload.conversation.status).toBe("closed");
  });

  it("announces nothing when a message is rejected", async () => {
    repoMock.findConversation.mockResolvedValue(
      conversationRow({ status: "closed" }),
    );

    await expect(
      sendMessage(customer, "conv-1", "hello"),
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(log).toEqual([]);
  });

  it("announces nothing when closing an already closed conversation", async () => {
    repoMock.findConversation.mockResolvedValue(
      conversationRow({ status: "closed" }),
    );

    await closeConversation(agent, "conv-1");

    expect(log).toEqual([]);
  });
});
