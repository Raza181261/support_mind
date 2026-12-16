import { describe, it, expect, vi, beforeEach } from 'vitest';
import { env } from '../../config/env';
import { AutomationError, isAutomationConfigured, postToAutomation } from './automation.client';
import { claimOnce, release } from './automation.dedupe';
import * as repo from './automation.repository';
import { notifyTicketEscalated } from './automation.notifier';

vi.mock('./automation.repository');
vi.mock('./automation.dedupe');
vi.mock('./automation.client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./automation.client')>()),
  postToAutomation: vi.fn(),
  isAutomationConfigured: vi.fn(),
}));

const ticket = (overrides: Partial<repo.TicketForNotification> = {}): repo.TicketForNotification => ({
  id: 'tk1', tenant_id: 't1', tenant_name: 'Acme', conversation_id: 'c1', priority: 'high',
  reason: 'no_knowledge', summary: 'Asks about X', created_at: new Date(), ...overrides,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(isAutomationConfigured).mockReturnValue(true);
  vi.mocked(repo.loadTicketForNotification).mockResolvedValue(ticket());
  vi.mocked(claimOnce).mockResolvedValue(true);
});

describe('notifyTicketEscalated (unit)', () => {
  it('sends the company, the ticket, a readable reason and links', async () => {
    expect(await notifyTicketEscalated('tk1')).toBe('sent');

    expect(postToAutomation).toHaveBeenCalledWith('ticket-escalated', expect.objectContaining({
      id: 'ticket.escalated:tk1',
      type: 'ticket.escalated',
      tenant: { id: 't1', name: 'Acme' },
      ticket: {
        id: 'tk1', priority: 'high', reason: 'no_knowledge', reasonLabel: 'Not in the knowledge base',
        summary: 'Asks about X', conversationId: 'c1',
      },
      links: {
        conversation: `${env.clientUrl}/dashboard?conversation=c1`,
        tickets: `${env.clientUrl}/dashboard/tickets`,
      },
    }));
  });

  it('skips when automation is off, the ticket is unknown, or the ticket is older than a day', async () => {
    vi.mocked(isAutomationConfigured).mockReturnValue(false);
    expect(await notifyTicketEscalated('tk1')).toBe('skipped');

    vi.mocked(isAutomationConfigured).mockReturnValue(true);
    vi.mocked(repo.loadTicketForNotification).mockResolvedValue(null);
    expect(await notifyTicketEscalated('tk1')).toBe('skipped');

    vi.mocked(repo.loadTicketForNotification).mockResolvedValue(ticket({ created_at: new Date(Date.now() - 25 * 3600_000) }));
    expect(await notifyTicketEscalated('tk1')).toBe('skipped');
    expect(postToAutomation).not.toHaveBeenCalled();
  });

  it('does not send the same ticket twice', async () => {
    vi.mocked(claimOnce).mockResolvedValue(false);

    expect(await notifyTicketEscalated('tk1')).toBe('duplicate');
    expect(postToAutomation).not.toHaveBeenCalled();
  });

  it('retries a temporary problem and then succeeds', async () => {
    vi.mocked(postToAutomation).mockRejectedValueOnce(new AutomationError('busy', true)).mockResolvedValue(undefined);

    expect(await notifyTicketEscalated('tk1', { retryDelayMs: 0 })).toBe('sent');
    expect(postToAutomation).toHaveBeenCalledTimes(2);
  });

  it('does not retry a permanent problem, and frees the ticket so it can be replayed', async () => {
    vi.mocked(postToAutomation).mockRejectedValue(new AutomationError('token rejected', false));

    await expect(notifyTicketEscalated('tk1', { retryDelayMs: 0 })).rejects.toThrow('token rejected');

    expect(postToAutomation).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith('automation:ticket:tk1');
  });

  it('gives up after the maximum number of attempts', async () => {
    vi.mocked(postToAutomation).mockRejectedValue(new AutomationError('busy', true));

    await expect(notifyTicketEscalated('tk1', { maxAttempts: 3, retryDelayMs: 0 })).rejects.toThrow('busy');

    expect(postToAutomation).toHaveBeenCalledTimes(3);
    expect(release).toHaveBeenCalled();
  });
});