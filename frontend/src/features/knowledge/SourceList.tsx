'use client';

import { useState } from 'react';
import type { SourceStatus } from '@/lib/types';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { formatBytes } from './files';
import { deleteSource, reindexSource } from './knowledgeSlice';

const STATUS: Record<SourceStatus, { label: string; style: string }> = {
  pending: { label: 'Waiting', style: 'bg-slate-100 text-slate-700' },
  processing: { label: 'Processing', style: 'bg-amber-100 text-amber-800' },
  ready: { label: 'Ready', style: 'bg-emerald-100 text-emerald-800' },
  failed: { label: 'Failed', style: 'bg-red-100 text-red-800' },
};

export function SourceList({ canManage }: { canManage: boolean }) {
  const dispatch = useAppDispatch();
  const { items, loaded, error } = useAppSelector((s) => s.knowledge);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function run(id: string, action: () => Promise<unknown>) {
    setBusyId(id);
    setActionError(null);
    try {
      await action();
      setConfirmingId(null);
    } catch (err) {
      setActionError((err as Error).message || 'Something went wrong');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <header className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold tracking-tight text-slate-900">
            Documents
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Files and indexing status
          </p>
        </div>
        {loaded && (
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
            {items.length}
          </span>
        )}
      </header>

      {actionError && (
        <p
          role="alert"
          className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {actionError}
        </p>
      )}

      {!loaded ? (
        error ? null : (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
            Loading…
          </p>
        )
      ) : items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm leading-6 text-slate-500">
          No documents yet. Upload a TXT, MD, PDF or DOCX file to get started.
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((source) => {
            const status = STATUS[source.status];
            const busy = busyId === source.id;
            return (
              <li
                key={source.id}
                className="rounded-xl border border-slate-200 bg-white p-3.5 transition hover:border-teal-200 hover:bg-slate-50 sm:p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        className="size-5"
                      >
                        <path
                          d="M13.5 3.75H7A2.25 2.25 0 0 0 4.75 6v12A2.25 2.25 0 0 0 7 20.25h10A2.25 2.25 0 0 0 19.25 18V9.5L13.5 3.75Z"
                          stroke="currentColor"
                          strokeLinejoin="round"
                          strokeWidth="1.6"
                        />
                        <path
                          d="M13.25 4v5.75H19M8 13h8M8 16h6"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="1.6"
                        />
                      </svg>
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {source.filename}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatBytes(source.sizeBytes)}
                        {source.status === 'ready' &&
                          ` · ${source.chunkCount} ${source.chunkCount === 1 ? 'passage' : 'passages'}`}
                      </p>
                      {source.status === 'failed' && source.error && (
                        <p className="mt-1 text-xs text-red-600">
                          {source.error}
                        </p>
                      )}
                    </div>
                  </div>

                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ring-current/15 ${status.style}`}
                  >
                    {status.label}
                  </span>
                </div>

                {canManage && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    {confirmingId === source.id ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void run(source.id, () =>
                              dispatch(deleteSource(source.id)).unwrap(),
                            )
                          }
                          className="cursor-pointer rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-red-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Confirm delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingId(null)}
                          className="cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        {(source.status === 'ready' ||
                          source.status === 'failed') && (
                          <button
                            type="button"
                            aria-label={`Re-index ${source.filename}`}
                            disabled={busy}
                            onClick={() =>
                              void run(source.id, () =>
                                dispatch(reindexSource(source.id)).unwrap(),
                              )
                            }
                            className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-900 hover:bg-slate-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Re-index
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Delete ${source.filename}`}
                          disabled={busy}
                          onClick={() => {
                            setActionError(null);
                            setConfirmingId(source.id);
                          }}
                          className="cursor-pointer rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 transition hover:border-red-800 hover:bg-red-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}