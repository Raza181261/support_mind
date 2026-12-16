import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { publishJson } from '../../config/kafka';
import { events } from '../../shared/events/events';
import { parseTicketMessage, registerAutomationBridge } from './automation.bridge';

vi.mock('../../config/kafka', () => ({
  publishJson: vi.fn(),
  TOPICS: { ticketEscalated: 'ticket.escalated' },
}));

const TICKET = '3f2b8c1e-5d4a-4e7b-9a10-2c6d8e0f1a23';
const TENANT = '9a7c1d2e-6b5f-4c3a-8e10-1d2c3b4a5f60';
const ticket = {
  id: TICKET, conversationId: 'c1', customerId: null, status: 'open', priority: 'high' as const,
  reason: 'no_knowledge' as const, summary: 'Asks about X', createdAt: new Date(), updatedAt: new Date(),
};

let stop: () => void;
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(publishJson).mockResolvedValue(undefined);
  stop = registerAutomationBridge();
});
afterEach(() => stop());

describe('automation bridge (unit)', () => {
  it('sends a new ticket to Kafka, keyed by the ticket id', () => {
    events.emit('ticket.created', { tenantId: TENANT, ticket });

    expect(publishJson).toHaveBeenCalledWith('ticket.escalated', TICKET, { ticketId: TICKET, tenantId: TENANT });
  });

  it('logs a failed publish instead of throwing', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(publishJson).mockRejectedValue(new Error('kafka down'));

    events.emit('ticket.created', { tenantId: TENANT, ticket });

    await vi.waitFor(() => expect(errorLog).toHaveBeenCalled());
    errorLog.mockRestore();
  });

  it('reads a valid queue message and ignores malformed ones', () => {
    const valid = Buffer.from(JSON.stringify({ ticketId: TICKET, tenantId: TENANT }));

    expect(parseTicketMessage(valid)).toEqual({ ticketId: TICKET, tenantId: TENANT });
    expect(parseTicketMessage(null)).toBeNull();
    expect(parseTicketMessage(Buffer.from('not json'))).toBeNull();
    expect(parseTicketMessage(Buffer.from('{"ticketId":"x"}'))).toBeNull();
  });
});