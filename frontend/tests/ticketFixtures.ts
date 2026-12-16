import type { Ticket } from '@/lib/types';

// 'aaaa' becomes the customer "Guest AAAA"
export const ticket = (id: string, overrides: Partial<Ticket> = {}): Ticket => ({
  id,
  conversationId: `c-${id}`,
  customerId: `${id.padEnd(8, '0')}-0000-4000-8000-000000000000`,
  status: 'open',
  priority: 'medium',
  reason: 'no_knowledge',
  summary: 'Asks about the weather',
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
  ...overrides,
});