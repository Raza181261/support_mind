import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { pool } from '../../config/db';
import { env } from '../../config/env';
import { truncateAllTables, flushRedis, closeDb } from '../../../tests/helpers/db';
import { startFakeN8n } from '../../../tests/helpers/fakeN8n';
import { notifyTicketEscalated } from './automation.notifier';
import { runDailySummaryIfDue } from './daily.summary';

let n8n: Awaited<ReturnType<typeof startFakeN8n>>;
let statuses: number[] = [];

beforeAll(async () => {
  // Answers with the next status from the list, and 200 when the list is empty
  n8n = await startFakeN8n(() => statuses.shift() ?? 200);
  env.automationBaseUrl = n8n.url;
  env.automationToken = 'integration-token';
  env.dailySummaryHourUtc = 0; // always "due"
});
beforeEach(async () => {
  await truncateAllTables();
  await flushRedis();
  n8n.received.length = 0;
  statuses = [];
});
afterAll(async () => {
  await n8n.close();
  env.automationBaseUrl = '';
  env.automationToken = '';
  env.dailySummaryHourUtc = 8;
  await closeDb();
});

async function seedTicket() {
  const tenantId = (await pool.query(`INSERT INTO tenants (name) VALUES ('Acme') RETURNING id`)).rows[0].id as string;
  const conversationId = (await pool.query(`INSERT INTO conversations (tenant_id) VALUES ($1) RETURNING id`, [tenantId])).rows[0].id as string;
  const ticket = await pool.query(
    `INSERT INTO tickets (tenant_id, conversation_id, reason, priority, summary)
     VALUES ($1, $2, 'no_knowledge', 'high', 'Asks about the weather') RETURNING id, created_at`,
    [tenantId, conversationId]
  );
  return {
    tenantId,
    conversationId,
    ticketId: ticket.rows[0].id as string,
    ticketCreatedAt: ticket.rows[0].created_at as Date,
  };
}

describe('n8n delivery (integration)', () => {
  it('delivers a ticket alert with the shared token', async () => {
    const { tenantId, conversationId, ticketId } = await seedTicket();

    expect(await notifyTicketEscalated(ticketId)).toBe('sent');

    expect(n8n.received).toHaveLength(1);
    expect(n8n.received[0]).toMatchObject({
      path: '/webhook/supportmind-ticket-escalated',
      token: 'integration-token',
      body: {
        type: 'ticket.escalated',
        tenant: { id: tenantId, name: 'Acme' },
        ticket: { id: ticketId, priority: 'high', summary: 'Asks about the weather', reasonLabel: 'Not in the knowledge base' },
      },
    });
    expect(n8n.received[0].body.links.conversation).toContain(conversationId);
  });

  it('sends an alert only once, even when asked twice', async () => {
    const { ticketId } = await seedTicket();

    expect(await notifyTicketEscalated(ticketId)).toBe('sent');
    expect(await notifyTicketEscalated(ticketId)).toBe('duplicate');

    expect(n8n.received).toHaveLength(1);
  });

  it('retries while n8n has temporary trouble', async () => {
    const { ticketId } = await seedTicket();
    statuses = [503, 500];

    expect(await notifyTicketEscalated(ticketId, { retryDelayMs: 0 })).toBe('sent');

    expect(n8n.received).toHaveLength(3);
  });

  it('sends one daily summary per active company, and only once per day', async () => {
    const { tenantId, ticketCreatedAt } = await seedTicket();
    const now = new Date(ticketCreatedAt.getTime() + 1000);

    expect(await runDailySummaryIfDue(now)).toBe('sent');
    expect(await runDailySummaryIfDue(now)).toBe('already-done');

    expect(n8n.received).toHaveLength(1);
    expect(n8n.received[0]).toMatchObject({
      path: '/webhook/supportmind-daily-summary',
      token: 'integration-token',
      body: { type: 'daily.summary', tenant: { id: tenantId, name: 'Acme' }, stats: { ticketsCreated: 1, openTickets: 1 } },
    });
  });
});