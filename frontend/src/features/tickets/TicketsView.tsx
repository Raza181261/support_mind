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
  urgent: 'bg-red-100 text-red-800 ring-red-200',
  high: 'bg-orange-100 text-orange-800 ring-orange-200',
  medium: 'bg-slate-100 text-slate-700 ring-slate-200',
  low: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
};

const STATUS_STYLE: Record<TicketStatus, string> = {
  open: 'bg-emerald-50 text-emerald-800',
  assigned: 'bg-sky-50 text-sky-800',
  in_progress: 'bg-teal-50 text-teal-800',
  resolved: 'bg-slate-100 text-slate-700',
  closed: 'bg-slate-100 text-slate-700',
};

const selectClass =
  'cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-500 hover:bg-slate-100 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20';

export function TicketsView() {
  const dispatch = useAppDispatch();
  const { items, filter, loaded, error } = useAppSelector((s) => s.tickets);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    void dispatch(fetchTickets(filter));
  }, [dispatch, filter]);

  async function change(
    id: string,
    changes: { status?: TicketStatus; priority?: TicketPriority },
  ) {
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
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-col gap-5 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-teal-700">
            Support workspace
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
            Tickets
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Conversations the AI assistant handed over to a person.
          </p>
        </div>

        <div className="inline-flex w-fit rounded-xl bg-slate-100 p-1">
          {FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filter === option.value}
              onClick={() => dispatch(filterChanged(option.value))}
              className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 ${
                filter === option.value
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:bg-slate-200 hover:text-slate-950'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </header>

      {(error || actionError) && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {actionError ?? error}
        </p>
      )}

      {!loaded ? (
        error ? null : (
          <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm">
            Loading…
          </p>
        )
      ) : tickets.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          {filter === 'active'
            ? 'No active tickets. Conversations the AI hands over will appear here.'
            : 'No finished tickets yet.'}
        </p>
      ) : (
        <ul className="space-y-4">
          {tickets.map((ticket) => {
            const customer = customerLabel({ customerId: ticket.customerId });
            const initials =
              customer === 'Guest'
                ? 'G'
                : customer.replace('Guest ', '').slice(0, 2);
            return (
              <li
                key={ticket.id}
                data-testid="ticket"
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-teal-200 hover:shadow-md sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-teal-100 text-xs font-bold text-teal-800">
                      {initials}
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-semibold text-slate-900">
                        {customer}
                      </h2>
                      <p className="mt-1 text-xs font-medium text-slate-500">
                        {REASON_LABELS[ticket.reason]} ·{' '}
                        {formatTime(ticket.createdAt)}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${PRIORITY_STYLE[ticket.priority]}`}
                  >
                    {PRIORITY_LABELS[ticket.priority]}
                  </span>
                </div>

                <blockquote className="mt-4 rounded-xl border-l-2 border-teal-500 bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">
                  <span className="font-semibold text-slate-500">
                    Customer asked:{' '}
                  </span>
                  {ticket.summary ?? 'No summary'}
                </blockquote>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[ticket.status]}`}
                    >
                      {STATUS_LABELS[ticket.status]}
                    </span>
                    <label className="sr-only" htmlFor={`ticket-status-${ticket.id}`}>
                      Status of ticket from {customer}
                    </label>
                    <select
                      id={`ticket-status-${ticket.id}`}
                      aria-label={`Status of ticket from ${customer}`}
                      value={ticket.status}
                      onChange={(e) =>
                        void change(ticket.id, {
                          status: e.target.value as TicketStatus,
                        })
                      }
                      className={selectClass}
                    >
                      {Object.entries(STATUS_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <label className="sr-only" htmlFor={`ticket-priority-${ticket.id}`}>
                      Priority of ticket from {customer}
                    </label>
                    <select
                      id={`ticket-priority-${ticket.id}`}
                      aria-label={`Priority of ticket from ${customer}`}
                      value={ticket.priority}
                      onChange={(e) =>
                        void change(ticket.id, {
                          priority: e.target.value as TicketPriority,
                        })
                      }
                      className={selectClass}
                    >
                      {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Link
                    href={`/dashboard?conversation=${ticket.conversationId}`}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-900 active:bg-teal-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
                  >
                    Open conversation
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="none"
                      className="size-4"
                    >
                      <path
                        d="M4 10h12m-5-5 5 5-5 5"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.7"
                      />
                    </svg>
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