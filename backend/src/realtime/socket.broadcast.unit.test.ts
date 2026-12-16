import { describe, it, expect } from 'vitest';
import { events } from '../shared/events/events';
import { conversationRoom, staffRoom } from './rooms';
import { registerBroadcasts } from './socket.broadcast';

type Operator = { to(room: string): Operator; emit(event: string, data?: unknown): boolean };
type Sent = { rooms: string[]; event: string; data: unknown };

// Stands in for the Socket.io server or the Redis emitter: it just writes down what was sent where
function fakeSender() {
  const sent: Sent[] = [];
  const operator = (rooms: string[]): Operator => ({
    to: (room) => operator([...rooms, room]),
    emit: (event, data) => {
      sent.push({ rooms, event, data });
      return true;
    },
  });
  return { sent, sender: { to: (room: string) => operator([room]) } };
}

const conversation = { id: 'c1', status: 'open' as const, customerId: null, assignedAgentId: null, createdAt: new Date() };
const message = { id: 'm1', conversationId: 'c1', senderType: 'customer' as const, content: 'hi', citations: null, createdAt: new Date() };
const ticket = {
  id: 'tk1', conversationId: 'c1', customerId: null, status: 'open', priority: 'high' as const,
  reason: 'no_knowledge' as const, summary: null, createdAt: new Date(), updatedAt: new Date(),
};

describe('registerBroadcasts (unit)', () => {
  it('sends conversation and message events to the staff and to the people in that conversation', () => {
    const { sent, sender } = fakeSender();
    const stop = registerBroadcasts(sender);

    events.emit('conversation.created', { tenantId: 't1', conversation });
    events.emit('conversation.updated', { tenantId: 't1', conversation });
    events.emit('message.created', { tenantId: 't1', message });
    stop();

    expect(sent).toEqual([
      { rooms: [staffRoom('t1')], event: 'conversation:new', data: conversation },
      { rooms: [staffRoom('t1'), conversationRoom('c1')], event: 'conversation:updated', data: conversation },
      { rooms: [staffRoom('t1'), conversationRoom('c1')], event: 'message:new', data: message },
    ]);
  });

  it('keeps tickets for staff only, and "assistant working" for the conversation only', () => {
    const { sent, sender } = fakeSender();
    const stop = registerBroadcasts(sender);

    events.emit('ticket.created', { tenantId: 't1', ticket });
    events.emit('ticket.updated', { tenantId: 't1', ticket });
    events.emit('assistant.working', { tenantId: 't1', conversationId: 'c1', working: true });
    stop();

    expect(sent).toEqual([
      { rooms: [staffRoom('t1')], event: 'ticket:new', data: ticket },
      { rooms: [staffRoom('t1')], event: 'ticket:updated', data: ticket },
      { rooms: [conversationRoom('c1')], event: 'assistant:working', data: { conversationId: 'c1', working: true } },
    ]);
  });

  it('stops sending when it is stopped', () => {
    const { sent, sender } = fakeSender();
    const stop = registerBroadcasts(sender);

    stop();
    events.emit('message.created', { tenantId: 't1', message });

    expect(sent).toEqual([]);
  });
});