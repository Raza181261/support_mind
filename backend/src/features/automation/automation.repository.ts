import { pool } from '../../config/db';

export type TicketForNotification = {
  id: string;
  tenant_id: string;
  tenant_name: string;
  conversation_id: string;
  priority: string;
  reason: string;
  summary: string | null;
  created_at: Date;
};

export async function loadTicketForNotification(ticketId: string): Promise<TicketForNotification | null> {
  const result = await pool.query<TicketForNotification>(
    `SELECT t.id, t.tenant_id, te.name AS tenant_name, t.conversation_id, t.priority, t.reason,
            t.summary, t.created_at
     FROM tickets t JOIN tenants te ON te.id = t.tenant_id
     WHERE t.id = $1`,
    [ticketId]
  );
  return result.rows[0] ?? null;
}

export type TenantStats = {
  tenant_id: string;
  tenant_name: string;
  new_conversations: number;
  ai_answers: number;
  tickets_created: number;
  tickets_resolved: number;
  open_tickets: number;
};

// One row per company that did something in the window. A company with nothing new is left out.
export async function loadDailyStats(from: Date, to: Date): Promise<TenantStats[]> {
  const result = await pool.query<TenantStats>(
    `WITH convs AS (
       SELECT tenant_id, count(*)::int AS n FROM conversations
       WHERE created_at >= $1 AND created_at < $2 GROUP BY tenant_id
     ), ai AS (
       SELECT c.tenant_id, count(*)::int AS n
       FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE m.sender_type = 'ai' AND m.citations IS NOT NULL AND m.created_at >= $1 AND m.created_at < $2
       GROUP BY c.tenant_id
     ), created AS (
       SELECT tenant_id, count(*)::int AS n FROM tickets
       WHERE created_at >= $1 AND created_at < $2 GROUP BY tenant_id
     ), resolved AS (
       SELECT tenant_id, count(*)::int AS n FROM tickets
       WHERE status IN ('resolved', 'closed') AND updated_at >= $1 AND updated_at < $2 GROUP BY tenant_id
     ), active AS (
       SELECT tenant_id, count(*)::int AS n FROM tickets
       WHERE status IN ('open', 'assigned', 'in_progress') GROUP BY tenant_id
     )
     SELECT t.id AS tenant_id, t.name AS tenant_name,
            coalesce(convs.n, 0) AS new_conversations, coalesce(ai.n, 0) AS ai_answers,
            coalesce(created.n, 0) AS tickets_created, coalesce(resolved.n, 0) AS tickets_resolved,
            coalesce(active.n, 0) AS open_tickets
     FROM tenants t
     LEFT JOIN convs ON convs.tenant_id = t.id
     LEFT JOIN ai ON ai.tenant_id = t.id
     LEFT JOIN created ON created.tenant_id = t.id
     LEFT JOIN resolved ON resolved.tenant_id = t.id
     LEFT JOIN active ON active.tenant_id = t.id
     WHERE coalesce(convs.n, 0) + coalesce(ai.n, 0) + coalesce(created.n, 0) + coalesce(resolved.n, 0) > 0
     ORDER BY t.name`,
    [from, to]
  );
  return result.rows;
}

export async function loadReasonCounts(from: Date, to: Date): Promise<Array<{ tenant_id: string; reason: string; n: number }>> {
  const result = await pool.query<{ tenant_id: string; reason: string; n: number }>(
    `SELECT tenant_id, reason, count(*)::int AS n FROM tickets
     WHERE created_at >= $1 AND created_at < $2 GROUP BY tenant_id, reason`,
    [from, to]
  );
  return result.rows;
}