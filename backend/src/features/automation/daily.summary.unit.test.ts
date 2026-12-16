import { describe, it, expect, vi, beforeEach } from 'vitest';
import { env } from '../../config/env';
import { isAutomationConfigured, postToAutomation } from './automation.client';
import { claimOnce } from './automation.dedupe';
import * as repo from './automation.repository';
import { runDailySummaryIfDue } from './daily.summary';

vi.mock('./automation.repository');
vi.mock('./automation.dedupe');
vi.mock('./automation.client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./automation.client')>()),
  postToAutomation: vi.fn(),
  isAutomationConfigured: vi.fn(),
}));

const NOW = new Date('2026-12-07T09:30:00.000Z');
const stats = (id: string, name: string, overrides: Partial<repo.TenantStats> = {}): repo.TenantStats => ({
  tenant_id: id, tenant_name: name, new_conversations: 10, ai_answers: 6, tickets_created: 4,
  tickets_resolved: 3, open_tickets: 5, ...overrides,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  env.dailySummaryHourUtc = 8;
  env.automationMaxAttempts = 1;
  env.automationRetryDelayMs = 0;
  vi.mocked(isAutomationConfigured).mockReturnValue(true);
  vi.mocked(claimOnce).mockResolvedValue(true);
  vi.mocked(repo.loadDailyStats).mockResolvedValue([stats('t1', 'Acme')]);
  vi.mocked(repo.loadReasonCounts).mockResolvedValue([]);
});

describe('runDailySummaryIfDue (unit)', () => {
  it('waits for the configured hour', async () => {
    expect(await runDailySummaryIfDue(new Date('2026-12-07T07:59:00.000Z'))).toBe('not-due');
    expect(repo.loadDailyStats).not.toHaveBeenCalled();
  });

  it('sends one summary per active company, with readable numbers', async () => {
    vi.mocked(repo.loadDailyStats).mockResolvedValue([
      stats('t1', 'Acme'),
      stats('t2', 'Globex', { new_conversations: 0, tickets_created: 2 }),
    ]);
    vi.mocked(repo.loadReasonCounts).mockResolvedValue([
      { tenant_id: 't1', reason: 'no_knowledge', n: 3 },
      { tenant_id: 't1', reason: 'low_confidence', n: 1 },
    ]);

    expect(await runDailySummaryIfDue(NOW)).toBe('sent');

    expect(postToAutomation).toHaveBeenCalledTimes(2);
    expect(postToAutomation).toHaveBeenNthCalledWith(1, 'daily-summary', expect.objectContaining({
      id: 'daily.summary:t1:2026-12-07',
      tenant: { id: 't1', name: 'Acme' },
      period: { from: '2026-12-06T09:30:00.000Z', to: '2026-12-07T09:30:00.000Z' },
      stats: {
        newConversations: 10, aiAnswers: 6, ticketsCreated: 4, ticketsResolved: 3, openTickets: 5,
        escalationRate: 0.4, ticketsByReason: { 'Not in the knowledge base': 3, 'AI was not sure': 1 },
      },
    }));
    expect(vi.mocked(postToAutomation).mock.calls[1][1]).toMatchObject({
      stats: { escalationRate: null, ticketsByReason: {} },
    });
  });

  it('runs only once per day', async () => {
    vi.mocked(claimOnce).mockResolvedValue(false);

    expect(await runDailySummaryIfDue(NOW)).toBe('already-done');
    expect(repo.loadDailyStats).not.toHaveBeenCalled();
  });

  it('does not let one failing company stop the others', async () => {
    vi.mocked(repo.loadDailyStats).mockResolvedValue([stats('t1', 'Acme'), stats('t2', 'Globex')]);
    vi.mocked(postToAutomation).mockRejectedValueOnce(new Error('n8n down')).mockResolvedValue(undefined);

    expect(await runDailySummaryIfDue(NOW)).toBe('sent');

    expect(postToAutomation).toHaveBeenCalledTimes(2);
  });

  it('does nothing when automation is not configured', async () => {
    vi.mocked(isAutomationConfigured).mockReturnValue(false);

    expect(await runDailySummaryIfDue(NOW)).toBe('skipped');
    expect(claimOnce).not.toHaveBeenCalled();
  });
});