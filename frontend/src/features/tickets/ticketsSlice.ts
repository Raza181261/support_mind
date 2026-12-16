import { createAsyncThunk, createSlice, isAnyOf, type PayloadAction } from '@reduxjs/toolkit';
import { apiFetch } from '@/lib/api';
import { matchesFilter, type TicketFilter } from '@/lib/ticketLabels';
import type { Ticket, TicketPriority, TicketStatus } from '@/lib/types';
import { logout, sessionEnded } from '../auth/authSlice';

export type TicketsState = {
  items: Ticket[]; // only the tickets of the current filter
  filter: TicketFilter;
  loaded: boolean;
  error: string | null;
};

const initialState: TicketsState = { items: [], filter: 'active', loaded: false, error: null };

export const fetchTickets = createAsyncThunk('tickets/fetch', async (filter: TicketFilter) => {
  const { tickets } = await apiFetch<{ tickets: Ticket[] }>(`/api/tickets?status=${filter}&limit=100`);
  return { filter, tickets };
});

export const updateTicket = createAsyncThunk(
  'tickets/update',
  async (input: { id: string; status?: TicketStatus; priority?: TicketPriority }) => {
    const { id, ...changes } = input;
    const { ticket } = await apiFetch<{ ticket: Ticket }>(`/api/tickets/${id}`, { method: 'PATCH', body: changes });
    return ticket;
  }
);

// A ticket belongs in the list only while it matches the tab we are looking at
function apply(state: TicketsState, ticket: Ticket) {
  state.items = state.items.filter((item) => item.id !== ticket.id);
  if (matchesFilter(ticket, state.filter)) state.items.push(ticket);
}

const slice = createSlice({
  name: 'tickets',
  initialState,
  reducers: {
    filterChanged(state, action: PayloadAction<TicketFilter>) {
      state.filter = action.payload;
      state.items = [];
      state.loaded = false;
      state.error = null;
    },
    // Used for live "ticket:new" and "ticket:updated" events
    ticketUpserted(state, action: PayloadAction<Ticket>) {
      apply(state, action.payload);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchTickets.fulfilled, (state, action) => {
        if (action.payload.filter !== state.filter) return; // the tab changed while we were loading
        state.items = action.payload.tickets;
        state.loaded = true;
        state.error = null;
      })
      .addCase(fetchTickets.rejected, (state, action) => {
        if (action.meta.arg !== state.filter) return;
        state.error = action.error.message ?? 'Could not load the tickets';
      })
      .addCase(updateTicket.fulfilled, (state, action) => {
        apply(state, action.payload);
      })
      .addMatcher(isAnyOf(logout.fulfilled, logout.rejected, sessionEnded), () => initialState);
  },
});

export const { filterChanged, ticketUpserted } = slice.actions;
export default slice.reducer;