import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { events } from '../../shared/events/events';
import { consumeRateLimit } from '../../shared/utils/rateLimiter';
import * as conversations from '../conversations/conversations.service';
import * as repo from './ai.repository';
import { handleCustomerMessage, setSupportAgent } from './ai.service';
import type { Outcome } from './ai.types';

vi.mock('./ai.repository');
vi.mock('../conversations/conversations.service');
vi.mock('../../shared/utils/rateLimiter', () => ({ consumeRateLimit: vi.fn() }));

const repoMock = vi.mocked(repo);
const conversationsMock = vi.mocked(conversations);
const run = vi.fn();

const context = (overrides: Partial<repo.MessageContext> = {}): repo.MessageContext => ({
  message_id: 'm1',
  sender_type: 'customer',
  content: 'Can I return items?',
  message_created_at: new Date(),
  conversation_id: 'c1',
  tenant_id: 't1',
  status: 'open',
  assigned_agent_id: null,
  settings: {},
  ...overrides,
});
const answer: Outcome = {
  kind: 'answer', reply: 'Within 14 days.',
  citations: [{ chunkId: 'k1', sourceId: 's1', title: 'returns.pdf', score: 0.8 }],
};
const handoff: Outcome = {
  kind: 'escalate', reason: 'no_knowledge', reply: 'I am connecting you with a support agent.',
  summary: 'Asks about the weather', priority: 'medium',
};
const ticket = {
  id: 'tk1', tenant_id: 't1', conversation_id: 'c1', priority: 'medium' as const, status: 'open',
  reason: 'no_knowledge' as const, summary: 'Asks about the weather', created_at: new Date(),
};

beforeEach(() => {
  vi.resetAllMocks();
  repoMock.loadMessageContext.mockResolvedValue(context());
  repoMock.hasLaterReply.mockResolvedValue(false);
  repoMock.recentHistory.mockResolvedValue([]);
  repoMock.createTicket.mockResolvedValue({ ticket, created: true });
  vi.mocked(consumeRateLimit).mockResolvedValue({ allowed: true, remaining: 5, retryAfterSeconds: 0 });
  setSupportAgent({ run });
  run.mockResolvedValue(answer);
});
afterEach(() => {
  setSupportAgent(null);
});

describe('handleCustomerMessage (unit)', () => {
  it('stays out of it when it should', async () => {
    const cases: Array<[string, Partial<repo.MessageContext> | 'reply']> = [
      ['a message from an agent', { sender_type: 'agent' }],
      ['a conversation that is not open', { status: 'escalated' }],
      ['a conversation a human has taken', { assigned_agent_id: 'a1' }],
      ['a company that turned the AI off', { settings: { ai: { enabled: false } } }],
      ['an old message', { message_created_at: new Date(Date.now() - 60 * 60_000) }],
      ['a message that already has a reply', 'reply'],
    ];

    for (const [name, change] of cases) {
      repoMock.hasLaterReply.mockResolvedValue(change === 'reply');
      repoMock.loadMessageContext.mockResolvedValue(context(change === 'reply' ? {} : change));
      expect(await handleCustomerMessage('m1'), name).toBe('skipped');
    }
    repoMock.loadMessageContext.mockResolvedValue(null);
    expect(await handleCustomerMessage('m1')).toBe('skipped');
    expect(run).not.toHaveBeenCalled();
  });

  it('posts the answer with its citations', async () => {
    expect(await handleCustomerMessage('m1')).toBe('answered');

    expect(conversationsMock.postAiMessage).toHaveBeenCalledWith('t1', 'c1', 'Within 14 days.', answer.kind === 'answer' && answer.citations);
    expect(repoMock.createTicket).not.toHaveBeenCalled();
  });

  it('creates a ticket, escalates the conversation and tells the customer', async () => {
    run.mockResolvedValue(handoff);
    const seen: unknown[] = [];
    const stop = events.on('ticket.created', (payload) => seen.push(payload));

    expect(await handleCustomerMessage('m1')).toBe('escalated');
    stop();

    expect(repoMock.createTicket).toHaveBeenCalledWith({
      tenantId: 't1', conversationId: 'c1', reason: 'no_knowledge', priority: 'medium', summary: 'Asks about the weather',
    });
    expect(conversationsMock.escalateConversation).toHaveBeenCalledWith('t1', 'c1');
    expect(conversationsMock.postAiMessage).toHaveBeenCalledWith('t1', 'c1', handoff.kind === 'escalate' && handoff.reply, null);
    expect(seen).toHaveLength(1);
  });

  it('does not tell the customer twice when the ticket already existed', async () => {
    run.mockResolvedValue(handoff);
    repoMock.createTicket.mockResolvedValue({ ticket, created: false });

    expect(await handleCustomerMessage('m1')).toBe('escalated');

    expect(conversationsMock.postAiMessage).not.toHaveBeenCalled();
  });

  it('hands over without calling the model when the company is over its AI limit', async () => {
    vi.mocked(consumeRateLimit).mockResolvedValue({ allowed: false, remaining: 0, retryAfterSeconds: 30 });

    expect(await handleCustomerMessage('m1')).toBe('escalated');

    expect(run).not.toHaveBeenCalled();
    expect(repoMock.createTicket).toHaveBeenCalledWith(expect.objectContaining({ reason: 'ai_busy' }));
  });
});