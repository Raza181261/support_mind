import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import { events } from '../shared/events/events';
import { startServer } from '../../tests/helpers/server';
import { truncateAllTables, flushRedis, closeDb } from '../../tests/helpers/db';
import { createAgent, createCompany, createGuest, startConversation } from '../../tests/helpers/factories';
import { closeAllSockets, connectSocket, emitWithAck, listen, sleep, waitForEvent } from '../../tests/helpers/socket';

let server: Awaited<ReturnType<typeof startServer>>;

beforeAll(async () => {
  server = await startServer();
});
beforeEach(async () => {
  await truncateAllTables();
  await flushRedis();
});
afterEach(closeAllSockets);
afterAll(async () => {
  await server.close();
  await closeDb();
});

const ticket = (id = 'tk1') => ({
  id, conversationId: 'c1', customerId: null, status: 'open', priority: 'medium' as const,
  reason: 'no_knowledge' as const, summary: 'Asks about X', createdAt: new Date(), updatedAt: new Date(),
});

async function setup() {
  const acme = await createCompany('Acme', 'admin@acme.com');
  const agent = await createAgent(acme.adminToken, 'agent@acme.com');
  const globex = await createCompany('Globex', 'admin@globex.com');
  return { acme, agent, globex };
}

describe('live ticket events (integration)', () => {
  it('tells the staff of the right company about a new ticket, and nobody else', async () => {
    const { acme, agent, globex } = await setup();
    const agentSocket = await connectSocket(server.baseUrl, agent.token);
    const globexSocket = await connectSocket(server.baseUrl, globex.adminToken);
    const globexHeard = listen(globexSocket, ['ticket:new']);

    const arrived = waitForEvent(agentSocket, 'ticket:new');
    events.emit('ticket.created', { tenantId: acme.tenantId, ticket: ticket() });

    expect(await arrived).toMatchObject({ id: 'tk1', reason: 'no_knowledge' });
    await sleep(200);
    expect(globexHeard).toEqual([]);
  });

  it('tells the staff of the right company about a changed ticket, and nobody else', async () => {
    const { acme, agent, globex } = await setup();
    const agentSocket = await connectSocket(server.baseUrl, agent.token);
    const globexSocket = await connectSocket(server.baseUrl, globex.adminToken);
    const globexHeard = listen(globexSocket, ['ticket:updated']);

    const arrived = waitForEvent(agentSocket, 'ticket:updated');
    events.emit('ticket.updated', { tenantId: acme.tenantId, ticket: { ...ticket(), status: 'resolved' } });

    expect(await arrived).toMatchObject({ id: 'tk1', status: 'resolved' });
    await sleep(200);
    expect(globexHeard).toEqual([]);
  });

  it('tells only the people in a conversation that the assistant is working', async () => {
    const { acme, agent } = await setup();
    const alice = await createGuest(acme.widgetKey, 'Alice');
    const bob = await createGuest(acme.widgetKey, 'Bob');
    const conversationId = await startConversation(alice.token);
    const aliceSocket = await connectSocket(server.baseUrl, alice.token);
    await emitWithAck(aliceSocket, 'conversation:join', { conversationId });
    const bobHeard = listen(await connectSocket(server.baseUrl, bob.token), ['assistant:working']);
    const agentHeard = listen(await connectSocket(server.baseUrl, agent.token), ['assistant:working']);

    const arrived = waitForEvent(aliceSocket, 'assistant:working');
    events.emit('assistant.working', { tenantId: acme.tenantId, conversationId, working: true });

    expect(await arrived).toEqual({ conversationId, working: true });
    await sleep(200);
    expect(bobHeard).toEqual([]);
    expect(agentHeard).toEqual([]);
  });
});