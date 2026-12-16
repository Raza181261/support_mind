import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import { pool } from '../../src/config/db';
import { env } from '../../src/config/env';
import { kafka, TOPICS } from '../../src/config/kafka';
import { events } from '../../src/shared/events/events';
import { truncateAllTables, flushRedis, closeDb } from '../helpers/db';
import { startFakeN8n } from '../helpers/fakeN8n';
import { registerAutomationBridge } from '../../src/features/automation/automation.bridge';
import { startAutomationWorker } from '../../src/features/automation/automation.worker';

let n8n: Awaited<ReturnType<typeof startFakeN8n>>;
let n8nStatus = 200;

// Everything started is remembered the moment it starts, so a test that fails early
// can never leave a worker or bridge running for the next test
const stoppers: Array<() => unknown> = [];
const startedWorkers: Array<Promise<{ stop: () => Promise<void> }>> = [];

beforeAll(async () => {
  n8n = await startFakeN8n(() => n8nStatus);
  env.automationBaseUrl = n8n.url;
  env.automationToken = 'system-token';
  env.automationMaxAttempts = 2;
  env.automationRetryDelayMs = 50;
});
beforeEach(async () => {
  await truncateAllTables();
  await flushRedis();
  n8n.received.length = 0;
  n8nStatus = 200;
});
afterEach(async () => {
  stoppers.splice(0).forEach((stop) => void stop());
  await Promise.all(
    startedWorkers.splice(0).map(async (started) => {
      try {
        await (await started).stop();
      } catch {
        // it never managed to start, so there is nothing to stop
      }
    })
  );
});
afterAll(async () => {
  await n8n.close();
  env.automationBaseUrl = '';
  env.automationToken = '';
  env.automationMaxAttempts = 4;
  env.automationRetryDelayMs = 1000;
  await closeDb();
});

async function startAutomation() {
  stoppers.push(registerAutomationBridge());
  const worker = startAutomationWorker();
  startedWorkers.push(worker);
  await worker;
}

// A real ticket in the database, announced the way the AI service announces it
async function escalatedTicket() {
  const tenantId = (await pool.query(`INSERT INTO tenants (name) VALUES ('Acme Inc') RETURNING id`)).rows[0].id as string;
  const conversationId = (await pool.query(`INSERT INTO conversations (tenant_id) VALUES ($1) RETURNING id`, [tenantId])).rows[0].id as string;
  const ticketId = (await pool.query(
    `INSERT INTO tickets (tenant_id, conversation_id, reason, priority, summary)
     VALUES ($1, $2, 'no_knowledge', 'high', 'Asks about the weather') RETURNING id`,
    [tenantId, conversationId]
  )).rows[0].id as string;

  events.emit('ticket.created', {
    tenantId,
    ticket: {
      id: ticketId, conversationId, customerId: null, status: 'open', priority: 'high', reason: 'no_knowledge',
      summary: 'Asks about the weather', createdAt: new Date(), updatedAt: new Date(),
    },
  });
  return { tenantId, conversationId, ticketId };
}

async function readDeadLetters() {
  const consumer = kafka.consumer({ groupId: `dead-letter-reader-${Date.now()}` });
  const messages: any[] = [];
  stoppers.push(() => consumer.disconnect());
  await consumer.connect();
  await consumer.subscribe({ topic: TOPICS.ticketEscalatedDead, fromBeginning: true });
  await consumer.run({
    eachMessage: async ({ message }) => {
      messages.push(JSON.parse(message.value!.toString()));
    },
  });
  return messages;
}

describe('System: n8n automation (needs Kafka running)', () => {
  it('an escalated ticket travels through Kafka and reaches n8n with the token', { timeout: 40_000 }, async () => {
    await startAutomation();

    const { tenantId, conversationId, ticketId } = await escalatedTicket();

    await vi.waitFor(() => expect(n8n.received).toHaveLength(1), { timeout: 25_000, interval: 300 });
    expect(n8n.received[0]).toMatchObject({
      path: '/webhook/supportmind-ticket-escalated',
      token: 'system-token',
      body: { type: 'ticket.escalated', tenant: { id: tenantId, name: 'Acme Inc' }, ticket: { id: ticketId, priority: 'high' } },
    });
    expect(n8n.received[0].body.links.conversation).toContain(conversationId);
  });

  it('when n8n keeps failing, the alert is parked in the dead-letter topic', { timeout: 40_000 }, async () => {
    n8nStatus = 500;
    await startAutomation();
    const dead = await readDeadLetters();

    const { tenantId, ticketId } = await escalatedTicket();

    await vi.waitFor(() => expect(dead).toHaveLength(1), { timeout: 25_000, interval: 300 });
    expect(dead[0]).toMatchObject({ ticketId, tenantId, error: expect.stringContaining('temporary') });
    expect(n8n.received).toHaveLength(2); // the first try and the one retry
  });
});