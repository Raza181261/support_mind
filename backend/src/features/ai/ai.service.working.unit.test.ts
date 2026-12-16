import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { events } from '../../shared/events/events';
import { consumeRateLimit } from '../../shared/utils/rateLimiter';
import * as conversations from '../conversations/conversations.service';
import * as repo from './ai.repository';
import { handleCustomerMessage, setSupportAgent } from './ai.service';

vi.mock('./ai.repository');
vi.mock('../conversations/conversations.service');
vi.mock('../../shared/utils/rateLimiter', () => ({ consumeRateLimit: vi.fn() }));

const run = vi.fn();
const order: Array<string | boolean> = [];
let stop: () => void;

beforeEach(() => {
  vi.resetAllMocks();
  order.length = 0;
  stop = events.on('assistant.working', ({ working }) => order.push(working));
  vi.mocked(repo.loadMessageContext).mockResolvedValue({
    message_id: 'm1', sender_type: 'customer', content: 'Can I return items?', message_created_at: new Date(),
    conversation_id: 'c1', tenant_id: 't1', customer_id: null, status: 'open', assigned_agent_id: null, settings: {},
  });
  vi.mocked(repo.hasLaterReply).mockResolvedValue(false);
  vi.mocked(repo.recentHistory).mockResolvedValue([]);
  vi.mocked(consumeRateLimit).mockResolvedValue({ allowed: true, remaining: 5, retryAfterSeconds: 0 });
  vi.mocked(conversations.postAiMessage).mockImplementation(async () => {
    order.push('reply saved');
    return null;
  });
  setSupportAgent({ run });
});
afterEach(() => {
  stop();
  setSupportAgent(null);
});

describe('assistant "working" signal (unit)', () => {
  it('switches on before the model runs and off only after the reply is saved', async () => {
    run.mockResolvedValue({ kind: 'answer', reply: 'Within 14 days.', citations: [] });

    await handleCustomerMessage('m1');

    expect(order).toEqual([true, 'reply saved', false]);
  });

  it('switches off even when something fails', async () => {
    run.mockRejectedValue(new Error('boom'));

    await expect(handleCustomerMessage('m1')).rejects.toThrow('boom');

    expect(order).toEqual([true, false]);
  });
});