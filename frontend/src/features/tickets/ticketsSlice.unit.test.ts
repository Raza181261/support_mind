import { describe, it, expect } from 'vitest';
import { ticket } from '../../../tests/ticketFixtures';
import { logout, sessionEnded } from '../auth/authSlice';
import reducer, {
  fetchTickets,
  filterChanged,
  ticketUpserted,
  updateTicket,
  type TicketsState,
} from './ticketsSlice';

const initial = reducer(undefined, { type: 'init' });
const withState = (patch: Partial<TicketsState>): TicketsState => ({ ...initial, ...patch });

const open = ticket('aaaa');
const finished = ticket('bbbb', { status: 'resolved' });

describe('tickets reducer (unit)', () => {
  it('uses a loaded list only when it is for the tab we are looking at', () => {
    let state = reducer(initial, fetchTickets.fulfilled({ filter: 'done', tickets: [finished] }, 'id', 'done'));
    expect(state.items).toEqual([]);

    state = reducer(state, fetchTickets.fulfilled({ filter: 'active', tickets: [open] }, 'id', 'active'));
    expect(state).toMatchObject({ items: [open], loaded: true, error: null });
  });

  it('adds a live ticket that belongs in the tab, and ignores one that does not', () => {
    let state = reducer(initial, ticketUpserted(open));
    state = reducer(state, ticketUpserted(finished));

    expect(state.items.map((t) => t.id)).toEqual(['aaaa']);
  });

  it('removes a ticket from the tab when it stops belonging there', () => {
    const before = withState({ items: [open], loaded: true });

    const state = reducer(before, ticketUpserted({ ...open, status: 'resolved' }));

    expect(state.items).toEqual([]);
  });

  it('applies an update from the server in place, or moves the ticket out of the tab', () => {
    const before = withState({ items: [open], loaded: true });
    const higher = { ...open, priority: 'urgent' as const };

    let state = reducer(before, updateTicket.fulfilled(higher, 'id', { id: 'aaaa', priority: 'urgent' }));
    expect(state.items).toEqual([higher]);

    state = reducer(state, updateTicket.fulfilled({ ...higher, status: 'closed' }, 'id', { id: 'aaaa', status: 'closed' }));
    expect(state.items).toEqual([]);
  });

  it('clears the list when the tab changes, and everything on logout or when the session ends', () => {
    const populated = withState({ items: [open], loaded: true });

    expect(reducer(populated, filterChanged('done'))).toMatchObject({ filter: 'done', items: [], loaded: false });
    expect(reducer(populated, logout.fulfilled(undefined, 'id'))).toEqual(initial);
    expect(reducer(populated, sessionEnded())).toEqual(initial);
  });
});