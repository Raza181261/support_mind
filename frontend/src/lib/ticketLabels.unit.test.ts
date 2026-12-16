import { describe, it, expect } from 'vitest';
import { ticket } from '../../tests/ticketFixtures';
import { matchesFilter, REASON_LABELS, sortTickets } from './ticketLabels';

describe('sortTickets (unit)', () => {
  it('puts the most urgent first, and the longest-waiting first within a priority', () => {
    const low = ticket('low', { priority: 'low' });
    const olderMedium = ticket('old', { createdAt: '2026-01-01T08:00:00.000Z' });
    const newerMedium = ticket('new', { createdAt: '2026-01-01T09:00:00.000Z' });
    const urgent = ticket('urgent', { priority: 'urgent' });
    const input = [low, newerMedium, urgent, olderMedium];

    expect(sortTickets(input).map((t) => t.id)).toEqual(['urgent', 'old', 'new', 'low']);
    expect(input[0]).toBe(low); // the original list is left alone
  });
});

describe('matchesFilter (unit)', () => {
  it('treats open, assigned and in progress as active, and resolved and closed as done', () => {
    for (const status of ['open', 'assigned', 'in_progress'] as const) {
      expect(matchesFilter({ status }, 'active'), status).toBe(true);
      expect(matchesFilter({ status }, 'done'), status).toBe(false);
    }
    for (const status of ['resolved', 'closed'] as const) {
      expect(matchesFilter({ status }, 'done'), status).toBe(true);
      expect(matchesFilter({ status }, 'active'), status).toBe(false);
    }
  });
});

describe('REASON_LABELS (unit)', () => {
  it('has a readable text for every reason the backend can send', () => {
    for (const reason of ['customer_requested', 'complaint', 'low_confidence', 'no_knowledge', 'ai_error', 'ai_busy', 'manual']) {
      expect(REASON_LABELS[reason as keyof typeof REASON_LABELS], reason).toBeTruthy();
    }
  });
});