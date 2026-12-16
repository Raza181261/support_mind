'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { customerLabel, formatTime } from '@/lib/labels';
import {
  PRIORITY_LABELS,
  REASON_LABELS,
  STATUS_LABELS,
  sortTickets,
  type TicketFilter,
} from '@/lib/ticketLabels';
import type { TicketPriority, TicketStatus } from '@/lib/types';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { fetchTickets, filterChanged, updateTicket } from './ticketsSlice';

const FILTERS: { value: TicketFilter; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'done', label: 'Done' },
];

const PRIORITY_STYLE: Record<TicketPriority, string> = {
  urgent: 'bg-red-100 text-red-800',
  high: 'bg-orange-100 text-orange-800',
  medium: 'bg-slate-100 text-slate-700',
  low: 'bg-green-100 text-green-800',
};

const selectClass = 'rounded-md border border-slate-300 px-2 py-1 text-sm';

export function TicketsView() {
  const dispatch = useAppDispatch();
  const { items, filter, loaded, error } = useAppSelector((s) => s.tickets);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    void dispatch(fetchTickets(filter));
  }, [dispatch, filter]);

  async function change(id: string, changes: { status?: TicketStatus; priority?: TicketPriority }) {
    setActionError(null);
    try {
      await dispatch(updateTicket({ id, ...changes })).unwrap();
    } catch (err) {
      // The select shows the value from the store, so it simply stays on the old one
      setActionError((err as Error).message || 'Could not update the ticket');
    }
  }

  const tickets = sortTickets(items);

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <header>
        <h1 className="text-xl font-semibold">Tickets</h1>
        <p className="text-sm text-slate-600">Conversations the AI assistant handed over to a person.</p>
      </header>

      <div className="flex gap-1">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={filter === option.value}
            onClick={() => dispatch(filterChanged(option.value))}
            className={`rounded-md px-3 py-1 text-sm ${
              filter === option.value ? 'bg-indigo-100 font-medium text-indigo-700' : 'text-slate-600'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {(error || actionError) && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
          {actionError ?? error}
        </p>
      )}

      {!loaded ? (
        error ? null : <p className="text-sm text-slate-500">Loading…</p>
      ) : tickets.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
          {filter === 'active'
            ? 'No active tickets. Conversations the AI hands over will appear here.'
            : 'No finished tickets yet.'}
        </p>
      ) : (
        <ul className="space-y-3">
          {tickets.map((ticket) => {
            const customer = customerLabel({ customerId: ticket.customerId });
            return (
              <li key={ticket.id} data-testid="ticket" className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{customer}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${PRIORITY_STYLE[ticket.priority]}`}>
                    {PRIORITY_LABELS[ticket.priority]}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  {REASON_LABELS[ticket.reason]} · {formatTime(ticket.createdAt)}
                </p>
                <p className="mt-2 text-sm">{ticket.summary ?? 'No summary'}</p>

                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <select
                    aria-label={`Status of ticket from ${customer}`}
                    value={ticket.status}
                    onChange={(e) => void change(ticket.id, { status: e.target.value as TicketStatus })}
                    className={selectClass}
                  >
                    {Object.entries(STATUS_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`Priority of ticket from ${customer}`}
                    value={ticket.priority}
                    onChange={(e) => void change(ticket.id, { priority: e.target.value as TicketPriority })}
                    className={selectClass}
                  >
                    {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <Link
                    href={`/dashboard?conversation=${ticket.conversationId}`}
                    className="text-sm text-indigo-600 underline"
                  >
                    Open conversation
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}