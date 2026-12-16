import { pool } from '../../config/db';

export type TicketRow = {
  id: string;
  conversation_id: string;
  customer_id: string | null;
  status: string;
  priority: string;
  reason: string;
  summary: string | null;
  created_at: Date;
  updated_at: Date;
};

const ACTIVE = ['open', 'assigned', 'in_progress'];
const DONE = ['resolved', 'closed'];

export async function listTickets(
  tenantId: string,
  group: 'active' | 'done' | undefined,
  limit: number
): Promise<TicketRow[]> {
  const statuses = group === 'active' ? ACTIVE : group === 'done' ? DONE : null;
  const result = await pool.query<TicketRow>(
    `SELECT t.id, t.conversation_id, c.customer_id, t.status, t.priority, t.reason, t.summary,
            t.created_at, t.updated_at
     FROM tickets t JOIN conversations c ON c.id = t.conversation_id
     WHERE t.tenant_id = $1 AND ($2::text[] IS NULL OR t.status = ANY($2::text[]))
     ORDER BY t.created_at DESC LIMIT $3`,
    [tenantId, statuses, limit]
  );
  return result.rows;
}

// The tenant filter is in the UPDATE itself, so another company's ticket can never be touched
export async function updateTicket(
  id: string,
  tenantId: string,
  changes: { status?: string; priority?: string }
): Promise<TicketRow | null> {
  const result = await pool.query<TicketRow>(
    `WITH updated AS (
       UPDATE tickets
       SET status = COALESCE($3, status), priority = COALESCE($4, priority), updated_at = now()
       WHERE id = $1 AND tenant_id = $2
       RETURNING *
     )
     SELECT u.id, u.conversation_id, c.customer_id, u.status, u.priority, u.reason, u.summary,
            u.created_at, u.updated_at
     FROM updated u JOIN conversations c ON c.id = u.conversation_id`,
    [id, tenantId, changes.status ?? null, changes.priority ?? null]
  );
  return result.rows[0] ?? null;
}   