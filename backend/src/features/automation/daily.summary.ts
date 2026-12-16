import { env } from '../../config/env';
import { isAutomationConfigured } from './automation.client';
import { claimOnce } from './automation.dedupe';
import { buildDailySummary, reasonLabel } from './automation.payloads';
import * as repo from './automation.repository';
import { sendWithRetry } from './automation.notifier';

const DAY_MS = 24 * 60 * 60 * 1000;

// Sends one summary per company that had activity in the last 24 hours. Returns how many were sent.
export async function runDailySummary(now: Date): Promise<number> {
  const period = { from: new Date(now.getTime() - DAY_MS), to: now };
  const [stats, reasonRows] = await Promise.all([
    repo.loadDailyStats(period.from, period.to),
    repo.loadReasonCounts(period.from, period.to),
  ]);

  const reasonsByTenant = new Map<string, Record<string, number>>();
  for (const row of reasonRows) {
    const reasons = reasonsByTenant.get(row.tenant_id) ?? {};
    reasons[reasonLabel(row.reason)] = row.n;
    reasonsByTenant.set(row.tenant_id, reasons);
  }

  let sent = 0;
  for (const row of stats) {
    try {
      await sendWithRetry('daily-summary', buildDailySummary(row, reasonsByTenant.get(row.tenant_id) ?? {}, period));
      sent += 1;
    } catch (error) {
      // One company's failure must not stop the others
      console.error(`[automation] daily summary for ${row.tenant_name} failed:`, (error as Error).message);
    }
  }
  return sent;
}

export type SummaryRun = 'sent' | 'not-due' | 'already-done' | 'skipped';

// Runs at most once per UTC day, once the configured hour has passed. A Redis lock makes sure
// that only one server does it.
export async function runDailySummaryIfDue(now: Date = new Date()): Promise<SummaryRun> {
  if (!isAutomationConfigured()) return 'skipped';
  if (now.getUTCHours() < env.dailySummaryHourUtc) return 'not-due';
  if (!(await claimOnce(`automation:daily-summary:${now.toISOString().slice(0, 10)}`, 2 * 24 * 60 * 60))) {
    return 'already-done';
  }
  await runDailySummary(now);
  return 'sent';
}

export function startDailySummaryScheduler(): () => void {
  const tick = () =>
    runDailySummaryIfDue().catch((error) => console.error('[automation] daily summary failed:', error));
  void tick(); // a server that starts after the hour still sends today's summary
  const timer = setInterval(tick, 60_000);
  timer.unref();
  return () => clearInterval(timer);
}