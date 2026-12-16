import { env } from '../../config/env';
import type { TenantStats, TicketForNotification } from './automation.repository';

// The same wording as the Tickets page
export const REASON_LABELS: Record<string, string> = {
  customer_requested: 'Customer asked for a person',
  complaint: 'Complaint',
  low_confidence: 'AI was not sure',
  no_knowledge: 'Not in the knowledge base',
  ai_error: 'AI had a problem',
  ai_busy: 'AI was busy',
  manual: 'Created by an agent',
};
export const reasonLabel = (reason: string): string => REASON_LABELS[reason] ?? reason;

export function buildTicketAlert(ticket: TicketForNotification, now: Date) {
  return {
    id: `ticket.escalated:${ticket.id}`, // unique per event, so a workflow can ignore duplicates
    type: 'ticket.escalated' as const,
    occurredAt: now.toISOString(),
    tenant: { id: ticket.tenant_id, name: ticket.tenant_name },
    ticket: {
      id: ticket.id,
      priority: ticket.priority,
      reason: ticket.reason,
      reasonLabel: reasonLabel(ticket.reason),
      summary: ticket.summary,
      conversationId: ticket.conversation_id,
    },
    links: {
      conversation: `${env.clientUrl}/dashboard?conversation=${ticket.conversation_id}`,
      tickets: `${env.clientUrl}/dashboard/tickets`,
    },
  };
}

export function buildDailySummary(
  stats: TenantStats,
  ticketsByReason: Record<string, number>,
  period: { from: Date; to: Date }
) {
  return {
    id: `daily.summary:${stats.tenant_id}:${period.to.toISOString().slice(0, 10)}`,
    type: 'daily.summary' as const,
    occurredAt: period.to.toISOString(),
    tenant: { id: stats.tenant_id, name: stats.tenant_name },
    period: { from: period.from.toISOString(), to: period.to.toISOString() },
    stats: {
      newConversations: stats.new_conversations,
      aiAnswers: stats.ai_answers,
      ticketsCreated: stats.tickets_created,
      ticketsResolved: stats.tickets_resolved,
      openTickets: stats.open_tickets,
      escalationRate:
        stats.new_conversations > 0 ? Math.min(1, stats.tickets_created / stats.new_conversations) : null,
      ticketsByReason,
    },
    links: { tickets: `${env.clientUrl}/dashboard/tickets` },
  };
}