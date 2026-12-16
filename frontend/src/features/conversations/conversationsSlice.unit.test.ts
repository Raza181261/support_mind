import { describe, it, expect } from 'vitest';
import { conversation, message } from '../../../tests/fixtures';
import { logout, sessionEnded } from '../auth/authSlice';
import reducer, {
  connectionChanged,
  conversationSelected,
  conversationUpserted,
  fetchMessages,
  messageReceived,
  typingChanged,
  type ConversationsState,
} from './conversationsSlice';

const initial = reducer(undefined, { type: 'init' });
const stateWith = (patch: Partial<ConversationsState>): ConversationsState => ({ ...initial, ...patch });

const c1 = conversation('c1', 'aaaa1111-0000-4000-8000-000000000001');
const c2 = conversation('c2', 'bbbb2222-0000-4000-8000-000000000002');

describe('conversations reducer (unit)', () => {
  it('puts a new conversation at the top', () => {
    const state = reducer(stateWith({ items: [c1] }), conversationUpserted(c2));

    expect(state.items.map((c) => c.id)).toEqual(['c2', 'c1']);
  });

  it('merges an update into an existing conversation', () => {
    const state = reducer(
      stateWith({ items: [c1] }),
      conversationUpserted({ ...c1, status: 'closed', assignedAgentId: 'u1' })
    );

    expect(state.items).toHaveLength(1);
    expect(state.items[0]).toMatchObject({
      id: 'c1',
      status: 'closed',
      assignedAgentId: 'u1',
      customerId: c1.customerId,
    });
  });

  it('adds a message to a loaded history only once', () => {
    const m1 = message('m1', 'c1', 'customer', 'hello');
    const m2 = message('m2', 'c1', 'agent', 'hi');
    let state = stateWith({ messages: { c1: [m1] }, selectedId: 'c1' });

    state = reducer(state, messageReceived(m1));
    state = reducer(state, messageReceived(m2));
    state = reducer(state, messageReceived(m2));

    expect(state.messages.c1.map((m) => m.id)).toEqual(['m1', 'm2']);
  });

  it('does not store messages for a conversation whose history is not loaded', () => {
    const state = reducer(initial, messageReceived(message('m1', 'c1', 'agent', 'hi')));

    expect(state.messages.c1).toBeUndefined();
  });

  it('counts unread customer messages in conversations that are not open', () => {
    let state = reducer(initial, messageReceived(message('m1', 'c1', 'customer', 'one')));
    state = reducer(state, messageReceived(message('m2', 'c1', 'customer', 'two')));

    expect(state.unread).toEqual({ c1: 2 });
  });

  it('does not count agent messages, or messages in the open conversation', () => {
    let state = stateWith({ selectedId: 'c1', messages: { c1: [] } });

    state = reducer(state, messageReceived(message('m1', 'c1', 'customer', 'seen already')));
    state = reducer(state, messageReceived(message('m2', 'c2', 'agent', 'from a colleague')));

    expect(state.unread).toEqual({});
  });

  it('clears the unread count when a conversation is selected', () => {
    const state = reducer(stateWith({ unread: { c1: 3, c2: 1 } }), conversationSelected('c1'));

    expect(state.selectedId).toBe('c1');
    expect(state.unread).toEqual({ c2: 1 });
  });

  it('tracks typing per conversation', () => {
    let state = reducer(initial, typingChanged({ conversationId: 'c1', isTyping: true }));
    expect(state.typing).toEqual({ c1: true });

    state = reducer(state, typingChanged({ conversationId: 'c1', isTyping: false }));
    expect(state.typing).toEqual({ c1: false });
  });

  it('replaces the history when it is loaded from the server', () => {
    const old = message('m0', 'c1', 'customer', 'old');
    const fresh = message('m1', 'c1', 'customer', 'fresh');

    const state = reducer(
      stateWith({ messages: { c1: [old] } }),
      fetchMessages.fulfilled({ conversationId: 'c1', messages: [fresh] }, 'request-id', 'c1')
    );

    expect(state.messages.c1).toEqual([fresh]);
  });

  it('wipes everything on logout and when the session ends', () => {
    const populated = stateWith({
      items: [c1],
      selectedId: 'c1',
      messages: { c1: [message('m1', 'c1', 'customer', 'x')] },
      unread: { c1: 1 },
      connected: true,
    });

    expect(reducer(populated, logout.fulfilled(undefined, 'request-id'))).toEqual(initial);
    expect(reducer(populated, sessionEnded())).toEqual(initial);
  });

  it('remembers whether the live connection is up', () => {
    expect(reducer(initial, connectionChanged(true)).connected).toBe(true);
  });
});