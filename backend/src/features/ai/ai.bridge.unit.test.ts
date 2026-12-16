import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { publishJson } from '../../config/kafka';
import { events } from '../../shared/events/events';
import { parseAiMessage, registerAiBridge } from './ai.bridge';

vi.mock('../../config/kafka', () => ({
  publishJson: vi.fn(),
  TOPICS: { messageCreated: 'message.created' },
}));

const MESSAGE = '3f2b8c1e-5d4a-4e7b-9a10-2c6d8e0f1a23';
const CONVERSATION = '9a7c1d2e-6b5f-4c3a-8e10-1d2c3b4a5f60';
const TENANT = '5b8d2e4f-7a6c-4d1b-9f20-3e4d5c6b7a81';

const message = (senderType: 'customer' | 'ai' | 'agent') => ({
  id: MESSAGE, conversationId: CONVERSATION, senderType, content: 'hi', citations: null, createdAt: new Date(),
});

let stop: () => void;
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(publishJson).mockResolvedValue(undefined);
  stop = registerAiBridge();
});
afterEach(() => stop());

describe('AI bridge (unit)', () => {
  it('sends customer messages to Kafka, keyed by conversation', () => {
    events.emit('message.created', { tenantId: TENANT, message: message('customer') });

    expect(publishJson).toHaveBeenCalledWith('message.created', CONVERSATION, {
      messageId: MESSAGE, conversationId: CONVERSATION, tenantId: TENANT,
    });
  });

  it('ignores AI and agent messages, so replies never loop', () => {
    events.emit('message.created', { tenantId: TENANT, message: message('ai') });
    events.emit('message.created', { tenantId: TENANT, message: message('agent') });

    expect(publishJson).not.toHaveBeenCalled();
  });

  it('logs a failed publish instead of throwing', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(publishJson).mockRejectedValue(new Error('kafka down'));

    events.emit('message.created', { tenantId: TENANT, message: message('customer') });

    await vi.waitFor(() => expect(errorLog).toHaveBeenCalled());
    errorLog.mockRestore();
  });

  it('reads a valid queue message and ignores malformed ones', () => {
    const valid = Buffer.from(JSON.stringify({ messageId: MESSAGE, conversationId: CONVERSATION, tenantId: TENANT }));

    expect(parseAiMessage(valid)).toEqual({ messageId: MESSAGE, conversationId: CONVERSATION, tenantId: TENANT });
    expect(parseAiMessage(null)).toBeNull();
    expect(parseAiMessage(Buffer.from('not json'))).toBeNull();
    expect(parseAiMessage(Buffer.from('{"messageId":"x"}'))).toBeNull();
  });
});