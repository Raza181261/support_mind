import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { pool } from '../../config/db';
import { truncateAllTables, closeDb } from '../../../tests/helpers/db';
import { loadDailyStats, loadReasonCounts, loadTicketForNotification } from './automation.repository';

const ago = (hours: number) => `now() - make_interval(hours => ${hours})`;

async function tenant(name: string) {
  return (await pool.query(`INSERT INTO tenants (name) VALUES ($1) RETURNING id`, [name])).rows[0].id as string;
}
async function conversation(tenantId: string, hoursAgo: number) {
  return (await pool.query(`INSERT INTO conversations (tenant_id, created_at) VALUES ($1, ${ago(hoursAgo)}) RETURNING id`, [tenantId])).rows[0].id as string;
}
async function aiMessage(conversationId: string, citations: string | null, hoursAgo: number) {
  await pool.query(
    `INSERT INTO messages (conversation_id, sender_type, content, citations, created_at)
     VALUES ($1, 'ai', 'text', $2, ${ago(hoursAgo)})`,
    [conversationId, citations]
  );
}
async function ticket(tenantId: string, conversationId: string, reason: string, status: string, createdHoursAgo: number, updatedHoursAgo: number) {
  return (await pool.query(
    `INSERT INTO tickets (tenant_id, conversation_id, reason, status, summary, created_at, updated_at)
     VALUES ($1, $2, $3, $4, 'Asks about X', ${ago(createdHoursAgo)}, ${ago(updatedHoursAgo)}) RETURNING id`,
    [tenantId, conversationId, reason, status]
  )).rows[0].id as string;
}

// Acme: one new conversation, one old one, 3 tickets in the window (one already resolved), 2 still open.
// Globex: nothing in the window, only an old open ticket.
async function seed() {
  const acme = await tenant('Acme');
  const globex = await tenant('Globex');
  const fresh = await conversation(acme, 1);
  const old = await conversation(acme, 72);
  await aiMessage(fresh, '[{"title":"returns.pdf"}]', 0); // an AI answer with a source
  await aiMessage(fresh, null, 0); // a hand-over message does not count
  await aiMessage(old, '[{"title":"returns.pdf"}]', 70); // too old
  await ticket(acme, fresh, 'no_knowledge', 'open', 1, 1);
  await ticket(acme, old, 'no_knowledge', 'resolved', 2, 1);
  await ticket(acme, old, 'low_confidence', 'open', 1, 1);
  await ticket(globex, await conversation(globex, 72), 'ai_error', 'open', 48, 48);
  return { acme, globex };
}

const window = () => ({ to: new Date(Date.now() + 60_000), from: new Date(Date.now() - 24 * 3600_000) });

beforeEach(truncateAllTables);
afterAll(closeDb);

describe('automation repository (integration)', () => {
  it('loads a ticket together with the name of its company', async () => {
    const { acme } = await seed();
    const row = await pool.query(`SELECT id FROM tickets WHERE tenant_id = $1 LIMIT 1`, [acme]);

    expect(await loadTicketForNotification(row.rows[0].id)).toMatchObject({
      tenant_id: acme, tenant_name: 'Acme', priority: 'medium', summary: 'Asks about X',
    });
    expect(await loadTicketForNotification('00000000-0000-4000-8000-000000000000')).toBeNull();
  });

  it('counts the last 24 hours per company, and leaves out companies with nothing new', async () => {
    const { acme } = await seed();
    const { from, to } = window();

    const stats = await loadDailyStats(from, to);

    expect(stats).toEqual([{
      tenant_id: acme, tenant_name: 'Acme', new_conversations: 1, ai_answers: 1,
      tickets_created: 3, tickets_resolved: 1, open_tickets: 2,
    }]);
  });

  it('counts the tickets created in the window by reason', async () => {
    const { acme } = await seed();
    const { from, to } = window();

    const rows = await loadReasonCounts(from, to);

    expect(rows.filter((r) => r.tenant_id === acme).sort((a, b) => a.reason.localeCompare(b.reason))).toEqual([
      { tenant_id: acme, reason: 'low_confidence', n: 1 },
      { tenant_id: acme, reason: 'no_knowledge', n: 2 },
    ]);
    expect(rows.some((r) => r.reason === 'ai_error')).toBe(false); // Globex's ticket is too old
  });
});