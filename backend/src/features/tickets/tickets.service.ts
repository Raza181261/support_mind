import { AppError } from '../../shared/errors/AppError';
import { events } from '../../shared/events/events';
import { isUniqueViolation } from '../../shared/utils/dbErrors';
import { requireTenantId } from '../../shared/utils/tenant';
import type { TicketView } from '../ai/ai.types';
import type { AccessTokenPayload } from '../auth/auth.types';
import * as repo from './tickets.repository';

function toTicket(row: repo.TicketRow): TicketView {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    customerId: row.customer_id,
    status: row.status,
    priority: row.priority as TicketView['priority'],
    reason: row.reason as TicketView['reason'],
    summary: row.summary,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listTickets(
  auth: AccessTokenPayload,
  group: 'active' | 'done' | undefined,
  limit: number
): Promise<TicketView[]> {
  const rows = await repo.listTickets(requireTenantId(auth), group, limit);
  return rows.map(toTicket);
}

export async function updateTicket(
  auth: AccessTokenPayload,
  id: string,
  changes: { status?: string; priority?: string }
): Promise<TicketView> {
  const tenantId = requireTenantId(auth);

  let row: repo.TicketRow | null;
  try {
    row = await repo.updateTicket(id, tenantId, changes);
  } catch (error) {
    // The database allows only one active ticket per conversation
    if (isUniqueViolation(error)) {
      throw new AppError(409, 'This conversation already has an active ticket.');
    }
    throw error;
  }
  if (!row) throw new AppError(404, 'Ticket not found');

  const ticket = toTicket(row);
  events.emit('ticket.updated', { tenantId, ticket });
  return ticket;
}