import { describe, it, expect, vi, beforeEach } from "vitest";
import * as repo from "./conversations.repository";
import {
  startConversation,
  listConversations,
  getConversation,
  sendMessage,
  assignToMe,
  closeConversation,
} from "./conversations.service";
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
const admin: AccessTokenPayload = {
  sub: "admin-1",
  tenantId: "tenant-1",
  role: "admin",
};

function fakeConversation(
  overrides: Partial<ConversationRecord> = {},
): ConversationRecord {
  return {
    id: "conv-1",
    tenant_id: "tenant-1",
    customer_id: "cust-1",
    assigned_agent_id: null,
    status: "open",
    created_at: new Date(),
    ...overrides,
  };
}

function fakeMessage(overrides: Partial<MessageRecord> = {}): MessageRecord {
  return {
    id: "msg-1",
    conversation_id: "conv-1",
    sender_type: "customer",
    content: "hi",
    citations: null,
    created_at: new Date(),
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("access scope (unit)", () => {
  it("limits a customer to their own conversations inside their company", async () => {
    repoMock.findConversation.mockResolvedValue(fakeConversation());

    await getConversation(customer, "conv-1");

    expect(repoMock.findConversation).toHaveBeenCalledWith("conv-1", {
      tenantId: "tenant-1",
      customerId: "cust-1",
    });
  });

  it("lets staff see the whole company, but only their company", async () => {
    repoMock.findConversation.mockResolvedValue(fakeConversation());

    await getConversation(agent, "conv-1");

    expect(repoMock.findConversation).toHaveBeenCalledWith("conv-1", {
      tenantId: "tenant-1",
    });
  });

  it("answers 404 when the conversation is not in scope", async () => {
    repoMock.findConversation.mockResolvedValue(null);

    await expect(getConversation(agent, "conv-9")).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("refuses an account that has no company", async () => {
    const orphan: AccessTokenPayload = {
      sub: "x",
      tenantId: null,
      role: "admin",
    };

    await expect(getConversation(orphan, "conv-1")).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(repoMock.findConversation).not.toHaveBeenCalled();
  });
});

describe("startConversation (unit)", () => {
  it("creates a conversation for the customer in their company", async () => {
    repoMock.createConversation.mockResolvedValue(fakeConversation());

    const result = await startConversation(customer);

    expect(repoMock.createConversation).toHaveBeenCalledWith(
      "tenant-1",
      "cust-1",
    );
    expect(result).toMatchObject({
      id: "conv-1",
      status: "open",
      customerId: "cust-1",
    });
  });

  it("does not let staff start one", async () => {
    await expect(startConversation(agent)).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(repoMock.createConversation).not.toHaveBeenCalled();
  });
});

describe("listConversations (unit)", () => {
  it("passes scope, status and limit to the repository", async () => {
    repoMock.listConversations.mockResolvedValue([fakeConversation()]);

    const result = await listConversations(customer, "open", 20);

    expect(repoMock.listConversations).toHaveBeenCalledWith(
      { tenantId: "tenant-1", customerId: "cust-1" },
      "open",
      20,
    );
    expect(result[0].id).toBe("conv-1");
  });
});

describe("sendMessage (unit)", () => {
  it('records a customer message as sender "customer"', async () => {
    repoMock.findConversation.mockResolvedValue(fakeConversation());
    repoMock.insertMessage.mockResolvedValue(fakeMessage());

    await sendMessage(customer, "conv-1", "hello");

    expect(repoMock.insertMessage).toHaveBeenCalledWith(
      "conv-1",
      "customer",
      "hello",
    );
  });

  it('records an agent message as sender "agent"', async () => {
    repoMock.findConversation.mockResolvedValue(fakeConversation());
    repoMock.insertMessage.mockResolvedValue(
      fakeMessage({ sender_type: "agent" }),
    );

    await sendMessage(agent, "conv-1", "hello");

    expect(repoMock.insertMessage).toHaveBeenCalledWith(
      "conv-1",
      "agent",
      "hello",
    );
  });

  it('records an admin message as sender "agent" too', async () => {
    repoMock.findConversation.mockResolvedValue(fakeConversation());
    repoMock.insertMessage.mockResolvedValue(
      fakeMessage({ sender_type: "agent" }),
    );

    await sendMessage(admin, "conv-1", "hello");

    expect(repoMock.insertMessage).toHaveBeenCalledWith(
      "conv-1",
      "agent",
      "hello",
    );
  });

  it("refuses to add messages to a closed conversation", async () => {
    repoMock.findConversation.mockResolvedValue(
      fakeConversation({ status: "closed" }),
    );

    await expect(
      sendMessage(customer, "conv-1", "hello"),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repoMock.insertMessage).not.toHaveBeenCalled();
  });

  it("answers 404 and stores nothing when the conversation is not visible", async () => {
    repoMock.findConversation.mockResolvedValue(null);

    await expect(
      sendMessage(customer, "conv-9", "hello"),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(repoMock.insertMessage).not.toHaveBeenCalled();
  });
});

describe("assignToMe (unit)", () => {
  it("assigns the conversation to the caller", async () => {
    repoMock.findConversation.mockResolvedValue(fakeConversation());
    repoMock.assignConversation.mockResolvedValue(
      fakeConversation({ assigned_agent_id: "agent-1" }),
    );

    const result = await assignToMe(agent, "conv-1");

    expect(repoMock.assignConversation).toHaveBeenCalledWith(
      "conv-1",
      "tenant-1",
      "agent-1",
    );
    expect(result.assignedAgentId).toBe("agent-1");
  });

  it("refuses to assign a closed conversation", async () => {
    repoMock.findConversation.mockResolvedValue(
      fakeConversation({ status: "closed" }),
    );

    await expect(assignToMe(agent, "conv-1")).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(repoMock.assignConversation).not.toHaveBeenCalled();
  });
});

describe("closeConversation (unit)", () => {
  it("closes an open conversation", async () => {
    repoMock.findConversation.mockResolvedValue(fakeConversation());
    repoMock.closeConversation.mockResolvedValue(
      fakeConversation({ status: "closed" }),
    );

    const result = await closeConversation(agent, "conv-1");

    expect(repoMock.closeConversation).toHaveBeenCalledWith(
      "conv-1",
      "tenant-1",
    );
    expect(result.status).toBe("closed");
  });

  it("does nothing when it is already closed", async () => {
    repoMock.findConversation.mockResolvedValue(
      fakeConversation({ status: "closed" }),
    );

    const result = await closeConversation(agent, "conv-1");

    expect(result.status).toBe("closed");
    expect(repoMock.closeConversation).not.toHaveBeenCalled();
  });
});
