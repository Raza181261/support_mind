import { pool } from "../../config/db";
import type {
  ConversationRecord,
  ConversationStatus,
  MessageRecord,
  Scope,
  SenderType,
} from "./conversations.types";

export async function createConversation(
  tenantId: string,
  customerId: string,
): Promise<ConversationRecord> {
  const result = await pool.query<ConversationRecord>(
    "INSERT INTO conversations (tenant_id, customer_id) VALUES ($1, $2) RETURNING *",
    [tenantId, customerId],
  );
  return result.rows[0];
}

// The tenant filter is ALWAYS applied. For customers, customer_id must match too.
export async function findConversation(
  id: string,
  scope: Scope,
): Promise<ConversationRecord | null> {
  const result = await pool.query<ConversationRecord>(
    `SELECT * FROM conversations
     WHERE id = $1 AND tenant_id = $2 AND ($3::uuid IS NULL OR customer_id = $3)`,
    [id, scope.tenantId, scope.customerId ?? null],
  );
  return result.rows[0] ?? null;
}

export async function listConversations(
  scope: Scope,
  status: ConversationStatus | undefined,
  limit: number,
): Promise<ConversationRecord[]> {
  const result = await pool.query<ConversationRecord>(
    `SELECT * FROM conversations
     WHERE tenant_id = $1
       AND ($2::uuid IS NULL OR customer_id = $2)
       AND ($3::text IS NULL OR status = $3)
     ORDER BY created_at DESC
     LIMIT $4`,
    [scope.tenantId, scope.customerId ?? null, status ?? null, limit],
  );
  return result.rows;
}

export async function assignConversation(
  id: string,
  tenantId: string,
  agentId: string,
): Promise<ConversationRecord | null> {
  const result = await pool.query<ConversationRecord>(
    "UPDATE conversations SET assigned_agent_id = $3 WHERE id = $1 AND tenant_id = $2 RETURNING *",
    [id, tenantId, agentId],
  );
  return result.rows[0] ?? null;
}

export async function closeConversation(
  id: string,
  tenantId: string,
): Promise<ConversationRecord | null> {
  const result = await pool.query<ConversationRecord>(
    `UPDATE conversations SET status = 'closed' WHERE id = $1 AND tenant_id = $2 RETURNING *`,
    [id, tenantId],
  );
  return result.rows[0] ?? null;
}

// export async function insertMessage(
//   conversationId: string,
//   senderType: SenderType,
//   content: string,
// ): Promise<MessageRecord> {
//   const result = await pool.query<MessageRecord>(
//     "INSERT INTO messages (conversation_id, sender_type, content) VALUES ($1, $2, $3) RETURNING *",
//     [conversationId, senderType, content],
//   );
//   return result.rows[0];
// }

export async function insertMessage(
  conversationId: string,
  senderType: SenderType,
  content: string,
  citations?: unknown,
): Promise<MessageRecord> {
  const result = await pool.query<MessageRecord>(
    "INSERT INTO messages (conversation_id, sender_type, content, citations) VALUES ($1, $2, $3, $4) RETURNING *",
    [
      conversationId,
      senderType,
      content,
      citations == null ? null : JSON.stringify(citations),
    ],
  );
  return result.rows[0];
}

// Only an OPEN conversation can become "escalated" (never a closed one)
export async function escalateConversation(
  id: string,
  tenantId: string,
): Promise<ConversationRecord | null> {
  const result = await pool.query<ConversationRecord>(
    `UPDATE conversations SET status = 'escalated' WHERE id = $1 AND tenant_id = $2 AND status = 'open' RETURNING *`,
    [id, tenantId],
  );
  return result.rows[0] ?? null;
}

// The latest N messages, returned oldest first (the order a chat window shows them).
export async function listMessages(
  conversationId: string,
  limit: number,
): Promise<MessageRecord[]> {
  const result = await pool.query<MessageRecord>(
    `SELECT * FROM (
       SELECT * FROM messages WHERE conversation_id = $1
       ORDER BY created_at DESC, id DESC LIMIT $2
     ) latest
     ORDER BY created_at ASC, id ASC`,
    [conversationId, limit],
  );
  return result.rows;
}
