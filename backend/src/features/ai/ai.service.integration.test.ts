import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { pool } from '../../config/db';
import { events } from '../../shared/events/events';
import { truncateAllTables, closeDb } from '../../../tests/helpers/db';
import { createCompany, createGuest, sendMessage, startConversation } from '../../../tests/helpers/factories';
import { handleCustomerMessage, setSupportAgent } from './ai.service';
import type { Passage } from './ai.types';
import { createSupportAgent } from './support.agent';

const PASSAGES: Passage[] = [
  {
    chunkId: '11111111-1111-4111-8111-111111111111',
    sourceId: '22222222-2222-4222-8222-222222222222',
    title: 'returns.pdf',
    content: 'Items may be returned within 14 days of delivery.',
    score: 0.8,
  },
];
const COVERED = JSON.stringify({
  intent: 'question', answer: 'You can return items within 14 days of delivery.', used_passages: [1],
  confidence: 0.9, escalate: false, summary: 'Asks about the return window', priority: 'low',
});
const UNCOVERED = JSON.stringify({
  intent: 'question', answer: '', used_passages: [], confidence: 0.1, escalate: true,
  summary: 'Asks about the weather', priority: 'medium',
});

function useModelAnswer(json: string) {
  setSupportAgent(createSupportAgent({ retrieve: async () => PASSAGES, ask: async () => json }));
}

const seen: Array<{ event: string; payload: any }> = [];
let stops: Array<() => void> = [];

beforeEach(async () => {
  await truncateAllTables();
  seen.length = 0;
  stops = [
    events.on('message.created', (payload) => seen.push({ event: 'message.created', payload })),
    events.on('conversation.updated', (payload) => seen.push({ event: 'conversation.updated', payload })),
    events.on('ticket.created', (payload) => seen.push({ event: 'ticket.created', payload })),
  ];
});
afterEach(() => {
  stops.forEach((stop) => stop());
  setSupportAgent(null);
});
afterAll(closeDb);

async function setup(text = 'Can items be returned within 14 days?') {
  const acme = await createCompany('Acme', 'admin@acme.com');
  const alice = await createGuest(acme.widgetKey, 'Alice');
  const conversationId = await startConversation(alice.token);
  const message = await sendMessage(alice.token, conversationId, text);
  return { acme, conversationId, messageId: message.id as string };
}

const botMessages = async (conversationId: string) =>
  (await pool.query(`SELECT sender_type, content, citations FROM messages WHERE conversation_id = $1 AND sender_type <> 'customer'`, [conversationId])).rows;

describe('AI service (integration)', () => {
  it('answers a covered question with citations and leaves the conversation open', async () => {
    useModelAnswer(COVERED);
    const { conversationId, messageId } = await setup();

    expect(await handleCustomerMessage(messageId)).toBe('answered');

    const replies = await botMessages(conversationId);
    expect(replies).toHaveLength(1);
    expect(replies[0]).toMatchObject({ sender_type: 'ai', content: 'You can return items within 14 days of delivery.' });
    expect(replies[0].citations).toEqual([{ chunkId: PASSAGES[0].chunkId, sourceId: PASSAGES[0].sourceId, title: 'returns.pdf', score: 0.8 }]);
    const status = await pool.query('SELECT status FROM conversations WHERE id = $1', [conversationId]);
    expect(status.rows[0].status).toBe('open');
    expect((await pool.query('SELECT count(*)::int AS n FROM tickets')).rows[0].n).toBe(0);
    expect(seen.some((e) => e.event === 'message.created' && e.payload.message.senderType === 'ai')).toBe(true);
  });

  it('hands an uncovered question to a human: ticket, escalated conversation, hand-over message, events', async () => {
    useModelAnswer(UNCOVERED);
    const { acme, conversationId, messageId } = await setup('What is the weather in Lahore today?');

    expect(await handleCustomerMessage(messageId)).toBe('escalated');

    const tickets = await pool.query('SELECT tenant_id, conversation_id, reason, priority, status, summary FROM tickets');
    expect(tickets.rows).toEqual([
      { tenant_id: acme.tenantId, conversation_id: conversationId, reason: 'no_knowledge', priority: 'medium', status: 'open', summary: 'Asks about the weather' },
    ]);
    const status = await pool.query('SELECT status FROM conversations WHERE id = $1', [conversationId]);
    expect(status.rows[0].status).toBe('escalated');
    const replies = await botMessages(conversationId);
    expect(replies).toHaveLength(1);
    expect(replies[0].content).toMatch(/support agent/);
    expect(seen.some((e) => e.event === 'conversation.updated' && e.payload.conversation.status === 'escalated')).toBe(true);
    expect(seen.some((e) => e.event === 'ticket.created' && e.payload.ticket.reason === 'no_knowledge')).toBe(true);
  });

  it('stays out of conversations a human has, that are closed, or where the AI is switched off', async () => {
    useModelAnswer(COVERED);
    const { acme, conversationId, messageId } = await setup();
    const agent = await pool.query(
      `INSERT INTO users (tenant_id, email, password_hash, role) VALUES ($1, 'a@acme.com', 'x', 'agent') RETURNING id`,
      [acme.tenantId]
    );

    await pool.query('UPDATE conversations SET assigned_agent_id = $2 WHERE id = $1', [conversationId, agent.rows[0].id]);
    expect(await handleCustomerMessage(messageId)).toBe('skipped');

    await pool.query('UPDATE conversations SET assigned_agent_id = NULL WHERE id = $1', [conversationId]);
    await pool.query(`UPDATE tenants SET settings = '{"ai":{"enabled":false}}' WHERE id = $1`, [acme.tenantId]);
    expect(await handleCustomerMessage(messageId)).toBe('skipped');

    await pool.query(`UPDATE tenants SET settings = '{}' WHERE id = $1`, [acme.tenantId]);
    await pool.query(`UPDATE conversations SET status = 'closed' WHERE id = $1`, [conversationId]);
    expect(await handleCustomerMessage(messageId)).toBe('skipped');

    expect(await botMessages(conversationId)).toHaveLength(0);
  });

  it('never answers the same message twice', async () => {
    useModelAnswer(COVERED);
    const { conversationId, messageId } = await setup();

    expect(await handleCustomerMessage(messageId)).toBe('answered');
    expect(await handleCustomerMessage(messageId)).toBe('skipped');

    expect(await botMessages(conversationId)).toHaveLength(1);
  });

  it('does not answer a message that is too old', async () => {
    useModelAnswer(COVERED);
    const { conversationId, messageId } = await setup();
    await pool.query(`UPDATE messages SET created_at = now() - interval '1 hour' WHERE id = $1`, [messageId]);

    expect(await handleCustomerMessage(messageId)).toBe('skipped');
    expect(await botMessages(conversationId)).toHaveLength(0);
  });
});