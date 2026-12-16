import type { Ticket, TicketPriority, TicketReason, TicketStatus } from './types';

export const REASON_LABELS: Record<TicketReason, string> = {
  customer_requested: 'Customer asked for a person',
  complaint: 'Complaint',
  low_confidence: 'AI was not sure',
  no_knowledge: 'Not in the knowledge base',
  ai_error: 'AI had a problem',
  ai_busy: 'AI was busy',
  manual: 'Created by an agent',
};

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Open',
  assigned: 'Assigned',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

export const PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

export type TicketFilter = 'active' | 'done';

const ACTIVE: TicketStatus[] = ['open', 'assigned', 'in_progress'];
export const isActive = (ticket: Pick<Ticket, 'status'>) => ACTIVE.includes(ticket.status);
export const matchesFilter = (ticket: Pick<Ticket, 'status'>, filter: TicketFilter) =>
  (filter === 'active') === isActive(ticket);

const RANK: Record<TicketPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

// Most urgent first, and within the same priority the one that has waited longest
export function sortTickets(tickets: Ticket[]): Ticket[] {
  return [...tickets].sort(
    (a, b) => RANK[a.priority] - RANK[b.priority] || a.createdAt.localeCompare(b.createdAt)
  );
}