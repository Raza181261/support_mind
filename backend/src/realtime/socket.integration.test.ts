import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import request from 'supertest';
import type { Socket } from 'socket.io-client';
import app from '../app';
import { env } from '../config/env';
import { pool } from '../config/db';
import { signAccessToken } from '../features/auth/tokens';
import { startServer } from '../../tests/helpers/server';
import { truncateAllTables, flushRedis, closeDb } from '../../tests/helpers/db';
import {
  createCompany,
  createAgent,
  createGuest,
  startConversation,
  bearer,
} from '../../tests/helpers/factories';
import {
  connectSocket,
  closeAllSockets,
  emitWithAck,
  waitForEvent,
  listen,
  sleep,
} from '../../tests/helpers/socket';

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

const connect = (token?: string) => connectSocket(server.baseUrl, token);
const join = (socket: Socket, conversationId: string) =>
  emitWithAck(socket, 'conversation:join', { conversationId });
const send = (socket: Socket, conversationId: string, content: string) =>
  emitWithAck(socket, 'message:send', { conversationId, content });

// Acme has an admin, an agent and two customers. Alice already has a conversation.
// Globex is a separate company.
async function setup() {
  const acme = await createCompany('Acme', 'admin@acme.com');
  const agent = await createAgent(acme.adminToken, 'agent@acme.com');
  const alice = await createGuest(acme.widgetKey, 'Alice');
  const bob = await createGuest(acme.widgetKey, 'Bob');
  const globex = await createCompany('Globex', 'admin@globex.com');
  const conversationId = await startConversation(alice.token);
  return { acme, agent, alice, bob, globex, conversationId };
}

describe('connecting (integration)', () => {
  it('rejects a connection without a token', async () => {
    await expect(connect()).rejects.toThrow('Authentication required');
  });

  it('rejects an invalid token', async () => {
    await expect(connect('garbage')).rejects.toThrow('Invalid or expired token');
  });

  it('accepts a valid token', async () => {
    const { alice } = await setup();

    const socket = await connect(alice.token);

    expect(socket.connected).toBe(true);
  });

  it('disconnects the socket when its token expires', async () => {
    const token = signAccessToken({ sub: 'u1', tenantId: 't1', role: 'customer' }, 2);
    const socket = await connect(token);

    const expired = waitForEvent(socket, 'auth:expired', 5000);
    const disconnected = waitForEvent<string>(socket, 'disconnect', 5000);

    await expired;
    expect(await disconnected).toBe('io server disconnect');
    expect(socket.connected).toBe(false);
  }, 10_000);
});

describe('joining a conversation (integration)', () => {
  it('lets a customer join their own conversation', async () => {
    const { alice, conversationId } = await setup();
    const socket = await connect(alice.token);

    const res = await join(socket, conversationId);

    expect(res.ok).toBe(true);
  });

  it('does not let another customer of the same company join', async () => {
    const { bob, conversationId } = await setup();
    const socket = await connect(bob.token);

    const res = await join(socket, conversationId);

    expect(res).toEqual({ ok: false, error: 'Conversation not found' });
  });

  it('does not let staff of another company join', async () => {
    const { globex, conversationId } = await setup();
    const socket = await connect(globex.adminToken);

    const res = await join(socket, conversationId);

    expect(res).toEqual({ ok: false, error: 'Conversation not found' });
  });

  it('rejects a malformed conversation id', async () => {
    const { alice } = await setup();
    const socket = await connect(alice.token);

    const res = await join(socket, 'not-a-uuid');

    expect(res).toEqual({ ok: false, error: 'Invalid conversation id' });
  });
});

describe('messages (integration)', () => {
  it('delivers a customer message live to the agent, and saves it', async () => {
    const { alice, agent, conversationId } = await setup();
    const aliceSocket = await connect(alice.token);
    const agentSocket = await connect(agent.token);
    await join(aliceSocket, conversationId);
    await join(agentSocket, conversationId);

    const arrived = waitForEvent(agentSocket, 'message:new');
    const ack = await send(aliceSocket, conversationId, 'Where is my order?');

    expect(ack.ok).toBe(true);
    expect(ack.data).toMatchObject({
      message: { content: 'Where is my order?', senderType: 'customer' },
    });
    expect(await arrived).toMatchObject({
      content: 'Where is my order?',
      senderType: 'customer',
      conversationId,
    });
    const saved = await pool.query(
      'SELECT content, sender_type FROM messages WHERE conversation_id = $1',
      [conversationId]
    );
    expect(saved.rows).toEqual([{ content: 'Where is my order?', sender_type: 'customer' }]);
  });

  it('delivers an agent reply live to the customer', async () => {
    const { alice, agent, conversationId } = await setup();
    const aliceSocket = await connect(alice.token);
    const agentSocket = await connect(agent.token);
    await join(aliceSocket, conversationId);
    await join(agentSocket, conversationId);

    const arrived = waitForEvent(aliceSocket, 'message:new');
    await send(agentSocket, conversationId, 'Let me check that.');

    expect(await arrived).toMatchObject({ content: 'Let me check that.', senderType: 'agent' });
  });

  it('lets staff hear every message of their company without joining the conversation', async () => {
    const { alice, agent, conversationId } = await setup();
    const aliceSocket = await connect(alice.token);
    const agentSocket = await connect(agent.token); // never joins the conversation
    await join(aliceSocket, conversationId);

    const arrived = waitForEvent(agentSocket, 'message:new');
    await send(aliceSocket, conversationId, 'Is anyone there?');

    expect(await arrived).toMatchObject({ content: 'Is anyone there?' });
  });

  it('sends nothing to people who are not part of the conversation', async () => {
    const { alice, bob, globex, conversationId } = await setup();
    const aliceSocket = await connect(alice.token);
    const bobSocket = await connect(bob.token);
    const globexSocket = await connect(globex.adminToken);
    await join(aliceSocket, conversationId);
    const bobHeard = listen(bobSocket, ['message:new']);
    const globexHeard = listen(globexSocket, ['message:new']);

    const own = waitForEvent(aliceSocket, 'message:new'); // proves the broadcast really happened
    await send(aliceSocket, conversationId, 'private question');
    await own;
    await sleep(200);

    expect(bobHeard).toEqual([]);
    expect(globexHeard).toEqual([]);
  });

  it('rejects an empty message and broadcasts nothing', async () => {
    const { alice, agent, conversationId } = await setup();
    const aliceSocket = await connect(alice.token);
    const agentSocket = await connect(agent.token);
    const heard = listen(agentSocket, ['message:new']);

    const ack = await send(aliceSocket, conversationId, '   ');
    await sleep(200);

    expect(ack).toEqual({ ok: false, error: 'Message cannot be empty' });
    expect(heard).toEqual([]);
  });

  it('rejects messages on a closed conversation', async () => {
    const { alice, agent, conversationId } = await setup();
    await request(app)
      .post(`/api/conversations/${conversationId}/close`)
      .set(bearer(agent.token))
      .expect(200);
    const aliceSocket = await connect(alice.token);

    const ack = await send(aliceSocket, conversationId, 'Hello?');

    expect(ack).toEqual({ ok: false, error: 'This conversation is closed' });
  });

  it('rejects sending to a conversation that belongs to someone else', async () => {
    const { bob, conversationId } = await setup();
    const bobSocket = await connect(bob.token);

    const ack = await send(bobSocket, conversationId, 'let me in');

    expect(ack).toEqual({ ok: false, error: 'Conversation not found' });
    const count = await pool.query('SELECT count(*)::int AS n FROM messages');
    expect(count.rows[0].n).toBe(0);
  });

  it('limits how fast one user can send messages', async () => {
    const { alice, conversationId } = await setup();
    const aliceSocket = await connect(alice.token);
    env.rateLimitEnabled = true;

    try {
      for (let i = 0; i < 20; i++) {
        expect((await send(aliceSocket, conversationId, `message ${i}`)).ok).toBe(true);
      }
      const blocked = await send(aliceSocket, conversationId, 'one more');

      expect(blocked).toEqual({ ok: false, error: 'You are sending messages too fast' });
    } finally {
      env.rateLimitEnabled = false;
    }
  });
});

describe('typing indicator (integration)', () => {
  it('shows the other person typing, but not the sender', async () => {
    const { alice, agent, conversationId } = await setup();
    const aliceSocket = await connect(alice.token);
    const agentSocket = await connect(agent.token);
    await join(aliceSocket, conversationId);
    await join(agentSocket, conversationId);
    const senderHeard = listen(agentSocket, ['typing']);

    const seen = waitForEvent(aliceSocket, 'typing');
    agentSocket.emit('typing', { conversationId, isTyping: true });

    expect(await seen).toEqual({
      conversationId,
      userId: agent.id,
      role: 'agent',
      isTyping: true,
    });
    await sleep(200);
    expect(senderHeard).toEqual([]);
  });

  it('ignores typing signals from someone who has not joined the conversation', async () => {
    const { alice, bob, conversationId } = await setup();
    const aliceSocket = await connect(alice.token);
    const bobSocket = await connect(bob.token);
    await join(aliceSocket, conversationId);
    const heard = listen(aliceSocket, ['typing']);

    bobSocket.emit('typing', { conversationId, isTyping: true });
    await sleep(300);

    expect(heard).toEqual([]);
  });
});

describe('live conversation updates (integration)', () => {
  it('tells staff instantly when a customer starts a conversation', async () => {
    const { agent, bob } = await setup();
    const agentSocket = await connect(agent.token);

    const arrived = waitForEvent(agentSocket, 'conversation:new');
    const id = await startConversation(bob.token);

    expect(await arrived).toMatchObject({ id, status: 'open', customerId: bob.id });
  });

  it('tells the customer and staff when a conversation is closed', async () => {
    const { alice, agent, conversationId } = await setup();
    const aliceSocket = await connect(alice.token);
    const agentSocket = await connect(agent.token);
    await join(aliceSocket, conversationId);

    const customerHears = waitForEvent(aliceSocket, 'conversation:updated');
    const staffHears = waitForEvent(agentSocket, 'conversation:updated');
    await request(app)
      .post(`/api/conversations/${conversationId}/close`)
      .set(bearer(agent.token))
      .expect(200);

    expect(await customerHears).toMatchObject({ id: conversationId, status: 'closed' });
    expect(await staffHears).toMatchObject({ id: conversationId, status: 'closed' });
  });

  it('does not tell other companies about new conversations', async () => {
    const { agent, bob, globex } = await setup();
    const agentSocket = await connect(agent.token);
    const globexSocket = await connect(globex.adminToken);
    const globexHeard = listen(globexSocket, ['conversation:new', 'conversation:updated']);

    const control = waitForEvent(agentSocket, 'conversation:new'); // proves the event was sent
    await startConversation(bob.token);
    await control;
    await sleep(200);

    expect(globexHeard).toEqual([]);
  });
});