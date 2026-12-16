import { pool } from "../../config/db";
import type { ChatTurn, EscalationReason, Priority } from "./ai.types";

export type MessageContext = {
  message_id: string;
  sender_type: "customer" | "ai" | "agent";
  content: string;
  message_created_at: Date;
  conversation_id: string;
  tenant_id: string;
  status: "open" | "escalated" | "closed";
  assigned_agent_id: string | null;
  settings: unknown; // the company's tenants.settings
  customer_id: string | null;
};

export async function loadMessageContext(
  messageId: string,
): Promise<MessageContext | null> {
  const result = await pool.query<MessageContext>(
    `SELECT m.id AS message_id, m.sender_type, m.content, m.created_at AS message_created_at,
            c.id AS conversation_id, c.tenant_id, c.customer_id, c.status, c.assigned_agent_id, t.settings
     FROM messages m
     JOIN conversations c ON c.id = m.conversation_id
     JOIN tenants t ON t.id = c.tenant_id
     WHERE m.id = $1`,
    [messageId],
  );
  return result.rows[0] ?? null;
}

// Did the AI or an agent already answer after this message? (a duplicate delivery, or a human got there first)
export async function hasLaterReply(
  conversationId: string,
  messageId: string,
): Promise<boolean> {
  const result = await pool.query<{ found: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM messages
       WHERE conversation_id = $1 AND sender_type <> 'customer'
         AND (created_at, id) > (SELECT created_at, id FROM messages WHERE id = $2)
     ) AS found`,
    [conversationId, messageId],
  );
  return result.rows[0].found;
}

// The messages before this one, oldest first
export async function recentHistory(
  conversationId: string,
  messageId: string,
  limit: number,
): Promise<ChatTurn[]> {
  const result = await pool.query<{ sender_type: string; content: string }>(
    `SELECT sender_type, content FROM messages
     WHERE conversation_id = $1
       AND (created_at, id) < (SELECT created_at, id FROM messages WHERE id = $2)
     ORDER BY created_at DESC, id DESC LIMIT $3`,
    [conversationId, messageId, limit],
  );
  return result.rows.reverse().map((row) => ({
    role: row.sender_type === "customer" ? "customer" : "assistant",
    content: row.content,
  }));
}

export type TicketRecord = {
  id: string;
  tenant_id: string;
  conversation_id: string;
  priority: Priority;
  status: string;
  reason: EscalationReason | "manual";
  summary: string | null;
  created_at: Date;
  updated_at: Date;
};

// One open ticket per conversation (a database rule). A second call returns the existing one.
export async function createTicket(input: {
  tenantId: string;
  conversationId: string;
  reason: EscalationReason;
  priority: Priority;
  summary: string;
}): Promise<{ ticket: TicketRecord; created: boolean }> {
  const inserted = await pool.query<TicketRecord>(
    `INSERT INTO tickets (tenant_id, conversation_id, reason, priority, summary)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (conversation_id) WHERE status IN ('open', 'assigned', 'in_progress') DO NOTHING
     RETURNING *`,
    [
      input.tenantId,
      input.conversationId,
      input.reason,
      input.priority,
      input.summary,
    ],
  );
  if (inserted.rows[0]) return { ticket: inserted.rows[0], created: true };

  const existing = await pool.query<TicketRecord>(
    `SELECT * FROM tickets WHERE conversation_id = $1 AND status IN ('open', 'assigned', 'in_progress')`,
    [input.conversationId],
  );
  return { ticket: existing.rows[0], created: false };
}
