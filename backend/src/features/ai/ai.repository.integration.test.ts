import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { pool } from '../../config/db';
import { truncateAllTables, closeDb } from '../../../tests/helpers/db';
import { escalateConversation, insertMessage } from '../conversations/conversations.repository';
import { createTicket, hasLaterReply, loadMessageContext, recentHistory } from './ai.repository';

async function seed() {
  const tenant = await pool.query(`INSERT INTO tenants (name, settings) VALUES ('Acme', $1) RETURNING id`, [
    JSON.stringify({ ai: { minConfidence: 0.7 } }),
  ]);
  const tenantId = tenant.rows[0].id as string;
  const customer = await pool.query(`INSERT INTO users (tenant_id, role) VALUES ($1, 'customer') RETURNING id`, [tenantId]);
  const conversation = await pool.query(
    `INSERT INTO conversations (tenant_id, customer_id) VALUES ($1, $2) RETURNING id`,
    [tenantId, customer.rows[0].id]
  );
  return { tenantId, conversationId: conversation.rows[0].id as string };
}

async function addMessage(conversationId: string, sender: 'customer' | 'ai' | 'agent', content: string, secondsAgo: number) {
  const r = await pool.query(
    `INSERT INTO messages (conversation_id, sender_type, content, created_at)
     VALUES ($1, $2, $3, now() - make_interval(secs => $4::int)) RETURNING id`,
    [conversationId, sender, content, secondsAgo]
  );
  return r.rows[0].id as string;
}

beforeEach(truncateAllTables);
afterAll(closeDb);

describe('AI repository (integration)', () => {
  it('loads a message together with its conversation and the company settings', async () => {
    const { tenantId, conversationId } = await seed();
    const id = await addMessage(conversationId, 'customer', 'Where is my order?', 5);

    const context = await loadMessageContext(id);

    expect(context).toMatchObject({
      message_id: id, sender_type: 'customer', content: 'Where is my order?',
      conversation_id: conversationId, tenant_id: tenantId, status: 'open', assigned_agent_id: null,
      settings: { ai: { minConfidence: 0.7 } },
    });
    expect(await loadMessageContext('00000000-0000-4000-8000-000000000000')).toBeNull();
  });

  it('knows whether the AI or an agent has already replied after a message', async () => {
    const { conversationId } = await seed();
    const first = await addMessage(conversationId, 'customer', 'one', 30);
    await addMessage(conversationId, 'customer', 'two', 20);
    expect(await hasLaterReply(conversationId, first)).toBe(false); // only another customer message follows

    await addMessage(conversationId, 'ai', 'answer', 10);
    const last = await addMessage(conversationId, 'customer', 'three', 1);

    expect(await hasLaterReply(conversationId, first)).toBe(true);
    expect(await hasLaterReply(conversationId, last)).toBe(false);
  });

  it('returns the conversation so far, oldest first, as customer and assistant turns', async () => {
    const { conversationId } = await seed();
    await addMessage(conversationId, 'customer', 'first', 50);
    await addMessage(conversationId, 'ai', 'second', 40);
    await addMessage(conversationId, 'customer', 'third', 30);
    await addMessage(conversationId, 'agent', 'fourth', 20);
    const current = await addMessage(conversationId, 'customer', 'fifth', 10);

    const history = await recentHistory(conversationId, current, 3);

    expect(history).toEqual([
      { role: 'assistant', content: 'second' },
      { role: 'customer', content: 'third' },
      { role: 'assistant', content: 'fourth' },
    ]);
  });

  it('allows only one open ticket per conversation, and a new one after it is resolved', async () => {
    const { tenantId, conversationId } = await seed();
    const input = { tenantId, conversationId, reason: 'no_knowledge' as const, priority: 'medium' as const, summary: 'Asks about X' };

    const first = await createTicket(input);
    const second = await createTicket(input);
    await pool.query(`UPDATE tickets SET status = 'resolved' WHERE id = $1`, [first.ticket.id]);
    const third = await createTicket(input);

    expect(first.created).toBe(true);
    expect(second).toMatchObject({ created: false, ticket: { id: first.ticket.id } });
    expect(third.created).toBe(true);
    expect(third.ticket.id).not.toBe(first.ticket.id);
  });

  it('escalates only an open conversation', async () => {
    const { tenantId, conversationId } = await seed();

    expect(await escalateConversation(conversationId, tenantId)).toMatchObject({ status: 'escalated' });
    expect(await escalateConversation(conversationId, tenantId)).toBeNull();

    await pool.query(`UPDATE conversations SET status = 'closed' WHERE id = $1`, [conversationId]);
    expect(await escalateConversation(conversationId, tenantId)).toBeNull();
    const row = await pool.query('SELECT status FROM conversations WHERE id = $1', [conversationId]);
    expect(row.rows[0].status).toBe('closed');
  });

  it('stores the citations of an AI message', async () => {
    const { conversationId } = await seed();
    const citations = [{ chunkId: 'c1', sourceId: 's1', title: 'returns.pdf', score: 0.8 }];

    const withCitations = await insertMessage(conversationId, 'ai', 'Within 14 days.', citations);
    const without = await insertMessage(conversationId, 'ai', 'Hello!');

    expect(withCitations.citations).toEqual(citations);
    expect(without.citations).toBeNull();
  });
});