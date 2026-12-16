import { publishJson, TOPICS } from '../../config/kafka';
import { events } from '../../shared/events/events';
import { isUuid } from '../../shared/utils/uuid';

export type TicketMessage = { ticketId: string; tenantId: string };

// Services never talk to Kafka directly. This listens to "ticket.created" and passes it on.
export function registerAutomationBridge(): () => void {
  return events.on('ticket.created', ({ tenantId, ticket }) => {
    const message: TicketMessage = { ticketId: ticket.id, tenantId };
    publishJson(TOPICS.ticketEscalated, ticket.id, message).catch((error) => {
      console.error('[automation] could not queue the ticket alert:', error);
    });
  });
}

export function parseTicketMessage(raw: Buffer | null): TicketMessage | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw.toString('utf8'));
    if (isUuid(data?.ticketId) && isUuid(data?.tenantId)) {
      return { ticketId: data.ticketId, tenantId: data.tenantId };
    }
  } catch {
    // not JSON
  }
  return null;
}