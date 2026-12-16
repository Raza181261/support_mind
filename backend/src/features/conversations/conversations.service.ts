import { AppError } from "../../shared/errors/AppError";
import { events } from "../../shared/events/events";
import { requireTenantId } from "../../shared/utils/tenant";
import type { AccessTokenPayload } from "../auth/auth.types";
import * as repo from "./conversations.repository";
import type {
  Conversation,
  ConversationRecord,
  ConversationStatus,
  Message,
  MessageRecord,
  Scope,
  SenderType,
} from "./conversations.types";

function toConversation(row: ConversationRecord): Conversation {
  return {
    id: row.id,
    status: row.status,
    customerId: row.customer_id,
    assignedAgentId: row.assigned_agent_id,
    createdAt: row.created_at,
  };
}

function toMessage(row: MessageRecord): Message {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderType: row.sender_type,
    content: row.content,
    citations: row.citations,
    createdAt: row.created_at,
  };
}

// The heart of tenant isolation: who is asking decides what they can reach.
function scopeFor(auth: AccessTokenPayload): Scope {
  const tenantId = requireTenantId(auth);
  return auth.role === "customer"
    ? { tenantId, customerId: auth.sub }
    : { tenantId };
}

async function getAccessibleConversation(
  auth: AccessTokenPayload,
  id: string,
): Promise<ConversationRecord> {
  const conversation = await repo.findConversation(id, scopeFor(auth));
  if (!conversation) {
    // 404 (not 403) so we never confirm that someone else's conversation exists
    throw new AppError(404, "Conversation not found");
  }
  return conversation;
}

export async function startConversation(
  auth: AccessTokenPayload,
): Promise<Conversation> {
  if (auth.role !== "customer") {
    throw new AppError(403, "Only customers can start a conversation");
  }
  const row = await repo.createConversation(requireTenantId(auth), auth.sub);
  const conversation = toConversation(row);
  events.emit("conversation.created", {
    tenantId: row.tenant_id,
    conversation,
  });
  return conversation;
}

export async function listConversations(
  auth: AccessTokenPayload,
  status: ConversationStatus | undefined,
  limit: number,
): Promise<Conversation[]> {
  const rows = await repo.listConversations(scopeFor(auth), status, limit);
  return rows.map(toConversation);
}

export async function getConversation(
  auth: AccessTokenPayload,
  id: string,
): Promise<Conversation> {
  return toConversation(await getAccessibleConversation(auth, id));
}

export async function listMessages(
  auth: AccessTokenPayload,
  conversationId: string,
  limit: number,
): Promise<Message[]> {
  const conversation = await getAccessibleConversation(auth, conversationId);
  const rows = await repo.listMessages(conversation.id, limit);
  return rows.map(toMessage);
}

export async function sendMessage(
  auth: AccessTokenPayload,
  conversationId: string,
  content: string,
): Promise<Message> {
  const conversation = await getAccessibleConversation(auth, conversationId);

  if (conversation.status === "closed") {
    throw new AppError(409, "This conversation is closed");
  }

  // The sender type comes from the verified role, never from the request
  const senderType: SenderType =
    auth.role === "customer" ? "customer" : "agent";
  const row = await repo.insertMessage(conversation.id, senderType, content);
  const message = toMessage(row);

  events.emit("message.created", { tenantId: conversation.tenant_id, message });
  return message;
}

export async function assignToMe(
  auth: AccessTokenPayload,
  conversationId: string,
): Promise<Conversation> {
  const conversation = await getAccessibleConversation(auth, conversationId);

  if (conversation.status === "closed") {
    throw new AppError(409, "This conversation is closed");
  }

  const row = await repo.assignConversation(
    conversation.id,
    conversation.tenant_id,
    auth.sub,
  );
  const updated = toConversation(row ?? conversation);
  events.emit("conversation.updated", {
    tenantId: conversation.tenant_id,
    conversation: updated,
  });
  return updated;
}

export async function closeConversation(
  auth: AccessTokenPayload,
  conversationId: string,
): Promise<Conversation> {
  const conversation = await getAccessibleConversation(auth, conversationId);

  if (conversation.status === "closed") {
    return toConversation(conversation); // closing twice is harmless, and announces nothing
  }

  const row = await repo.closeConversation(
    conversation.id,
    conversation.tenant_id,
  );
  const updated = toConversation(row ?? conversation);
  events.emit("conversation.updated", {
    tenantId: conversation.tenant_id,
    conversation: updated,
  });
  return updated;
}

// Used by the AI assistant, which is not a logged-in user
export async function postAiMessage(
  tenantId: string,
  conversationId: string,
  content: string,
  citations: unknown,
): Promise<Message | null> {
  const conversation = await repo.findConversation(conversationId, {
    tenantId,
  });
  if (!conversation || conversation.status === "closed") return null;

  const row = await repo.insertMessage(
    conversation.id,
    "ai",
    content,
    citations,
  );
  const message = toMessage(row);
  events.emit("message.created", { tenantId: conversation.tenant_id, message });
  return message;
}

export async function escalateConversation(
  tenantId: string,
  conversationId: string,
): Promise<Conversation | null> {
  const row = await repo.escalateConversation(conversationId, tenantId);
  if (!row) return null;

  const conversation = toConversation(row);
  events.emit("conversation.updated", { tenantId, conversation });
  return conversation;
}
