import { env } from '../../config/env';
import { AutomationError, isAutomationConfigured, postToAutomation, type AutomationKind } from './automation.client';
import { claimOnce, release } from './automation.dedupe';
import { buildTicketAlert } from './automation.payloads';
import * as repo from './automation.repository';

const DEDUPE_TTL_SECONDS = 7 * 24 * 60 * 60;
const MAX_ALERT_AGE_MS = 24 * 60 * 60 * 1000; // an alert older than a day is no longer news

export type NotifyResult = 'sent' | 'duplicate' | 'skipped';
export type SendOptions = { maxAttempts?: number; retryDelayMs?: number };

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Temporary problems are retried with growing waits (1s, 2s, 4s ...). Permanent ones are not.
export async function sendWithRetry(kind: AutomationKind, payload: unknown, options: SendOptions = {}): Promise<void> {
  const { maxAttempts = env.automationMaxAttempts, retryDelayMs = env.automationRetryDelayMs } = options;

  for (let attempt = 1; ; attempt++) {
    try {
      return await postToAutomation(kind, payload);
    } catch (error) {
      const retryable = error instanceof AutomationError ? error.retryable : true;
      if (!retryable || attempt >= maxAttempts) throw error;
      await sleep(retryDelayMs * 2 ** (attempt - 1));
    }
  }
}

export async function notifyTicketEscalated(ticketId: string, options: SendOptions = {}): Promise<NotifyResult> {
  if (!isAutomationConfigured()) return 'skipped';

  const ticket = await repo.loadTicketForNotification(ticketId);
  if (!ticket || Date.now() - ticket.created_at.getTime() > MAX_ALERT_AGE_MS) return 'skipped';

  const key = `automation:ticket:${ticketId}`;
  if (!(await claimOnce(key, DEDUPE_TTL_SECONDS))) return 'duplicate';

  try {
    await sendWithRetry('ticket-escalated', buildTicketAlert(ticket, new Date()), options);
    return 'sent';
  } catch (error) {
    await release(key); // so a replay from the dead-letter topic can send it again
    throw error;
  }
}