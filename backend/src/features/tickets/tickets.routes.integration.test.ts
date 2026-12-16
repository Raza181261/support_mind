import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { pool } from '../../config/db';
import { events } from '../../shared/events/events';
import { truncateAllTables, closeDb } from '../../../tests/helpers/db';
import { bearer, createAgent, createCompany, createGuest, startConversation } from '../../../tests/helpers/factories';

async function addTicket(
  tenantId: string,
  conversationId: string,
  options: { status?: string; priority?: string; hoursAgo?: number } = {}
) {
  const result = await pool.query(
    `INSERT INTO tickets (tenant_id, conversation_id, reason, priority, status, summary, created_at)
     VALUES ($1, $2, 'no_knowledge', $3, $4, 'Asks about X', now() - make_interval(hours => $5::int)) RETURNING id`,
    [tenantId, conversationId, options.priority ?? 'medium', options.status ?? 'open', options.hoursAgo ?? 0]
  );
  return result.rows[0].id as string;
}

async function setup() {
  const acme = await createCompany('Acme', 'admin@acme.com');
  const agent = await createAgent(acme.adminToken, 'agent@acme.com');
  const alice = await createGuest(acme.widgetKey, 'Alice');
  const bob = await createGuest(acme.widgetKey, 'Bob');
  const globex = await createCompany('Globex', 'admin@globex.com');
  const globexGuest = await createGuest(globex.widgetKey, 'Gina');
  return {
    acme, agent, alice, globex,
    aliceChat: await startConversation(alice.token),
    bobChat: await startConversation(bob.token),
    globexChat: await startConversation(globexGuest.token),
  };
}

beforeEach(truncateAllTables);
afterAll(closeDb);

describe('GET /api/tickets (integration)', () => {
  it('lists the company’s tickets newest first, filtered by group, for staff only', async () => {
    const { acme, agent, alice, globex, aliceChat, bobChat, globexChat } = await setup();
    const older = await addTicket(acme.tenantId, aliceChat, { hoursAgo: 2 });
    const newer = await addTicket(acme.tenantId, bobChat, { hoursAgo: 1 });
    const finished = await addTicket(acme.tenantId, aliceChat, { status: 'resolved', hoursAgo: 3 });
    await addTicket(globex.tenantId, globexChat);
    const get = (query: string, token = agent.token) => request(app).get(`/api/tickets${query}`).set(bearer(token));
    const ids = (res: request.Response) => res.body.tickets.map((t: { id: string }) => t.id);

    const active = await get('?status=active');
    expect(active.status).toBe(200);
    expect(ids(active)).toEqual([newer, older]);
    expect(active.body.tickets[1]).toMatchObject({ conversationId: aliceChat, customerId: alice.id, reason: 'no_knowledge' });
    expect(ids(await get('?status=done'))).toEqual([finished]);
    expect(ids(await get(''))).toHaveLength(3);
    expect((await get('?status=weird')).status).toBe(400);
    expect((await get('', alice.token)).status).toBe(403);
    expect((await request(app).get('/api/tickets')).status).toBe(401);
  });
});

describe('PATCH /api/tickets/:id (integration)', () => {
  it('changes the status and the priority, and announces it', async () => {
    const { acme, agent, aliceChat } = await setup();
    const id = await addTicket(acme.tenantId, aliceChat);
    const before = (await pool.query('SELECT updated_at FROM tickets WHERE id = $1', [id])).rows[0].updated_at as Date;
    const seen: Array<{ tenantId: string }> = [];
    const stop = events.on('ticket.updated', (payload) => seen.push(payload));

    const res = await request(app).patch(`/api/tickets/${id}`).set(bearer(agent.token)).send({ status: 'in_progress', priority: 'high' });
    stop();

    expect(res.status).toBe(200);
    expect(res.body.ticket).toMatchObject({ id, status: 'in_progress', priority: 'high' });
    const after = (await pool.query('SELECT updated_at FROM tickets WHERE id = $1', [id])).rows[0].updated_at as Date;
    expect(after.getTime()).toBeGreaterThan(before.getTime());
    expect(seen).toEqual([expect.objectContaining({ tenantId: acme.tenantId })]);
  });

  it('refuses invalid changes, other companies’ tickets, malformed ids and customers', async () => {
    const { acme, alice, globex, aliceChat } = await setup();
    const id = await addTicket(acme.tenantId, aliceChat);
    const patch = (path: string, token: string, body: object) =>
      request(app).patch(`/api/tickets/${path}`).set(bearer(token)).send(body);

    expect((await patch(id, acme.adminToken, {})).status).toBe(400);
    expect((await patch(id, acme.adminToken, { status: 'weird' })).status).toBe(400);
    expect((await patch(id, globex.adminToken, { status: 'resolved' })).status).toBe(404);
    expect((await patch('not-a-uuid', acme.adminToken, { status: 'resolved' })).status).toBe(404);
    expect((await patch(id, alice.token, { status: 'resolved' })).status).toBe(403);
    const row = await pool.query('SELECT status FROM tickets WHERE id = $1', [id]);
    expect(row.rows[0].status).toBe('open');
  });

  it('will not reopen a ticket while its conversation already has an active one', async () => {
    const { acme, aliceChat } = await setup();
    const finished = await addTicket(acme.tenantId, aliceChat, { status: 'resolved' });
    await addTicket(acme.tenantId, aliceChat); // a newer, active ticket for the same conversation

    const res = await request(app).patch(`/api/tickets/${finished}`).set(bearer(acme.adminToken)).send({ status: 'open' });

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/already has an active ticket/);
  });
});