'use client';

import { useState } from 'react';
import type { SourceStatus } from '@/lib/types';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { formatBytes } from './files';
import { deleteSource, reindexSource } from './knowledgeSlice';

const STATUS: Record<SourceStatus, { label: string; style: string }> = {
  pending: { label: 'Waiting', style: 'bg-slate-100 text-slate-700' },
  processing: { label: 'Processing', style: 'bg-amber-100 text-amber-800' },
  ready: { label: 'Ready', style: 'bg-green-100 text-green-800' },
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

  if (!loaded) return error ? null : <p className="text-sm text-slate-500">Loading…</p>;
  if (items.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
        No documents yet. Upload a TXT, MD, PDF or DOCX file to get started.
      </p>
    );
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="mb-2 font-semibold">Documents</h2>
      {actionError && (
        <p role="alert" className="mb-2 rounded-md bg-red-50 p-2 text-sm text-red-700">
          {actionError}
        </p>
      )}
      <ul className="divide-y divide-slate-100">
        {items.map((source) => {
          const status = STATUS[source.status];
          const busy = busyId === source.id;
          return (
            <li key={source.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{source.filename}</p>
                <p className="text-xs text-slate-500">
                  {formatBytes(source.sizeBytes)}
                  {source.status === 'ready' &&
                    ` · ${source.chunkCount} ${source.chunkCount === 1 ? 'passage' : 'passages'}`}
                </p>
                {source.status === 'failed' && source.error && (
                  <p className="mt-1 text-xs text-red-600">{source.error}</p>
                )}
              </div>

              <div className="flex items-center gap-3">
                <span className={`rounded-full px-2 py-0.5 text-xs ${status.style}`}>{status.label}</span>
                {canManage &&
                  (confirmingId === source.id ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void run(source.id, () => dispatch(deleteSource(source.id)).unwrap())}
                        className="text-sm text-red-600"
                      >
                        Confirm delete
                      </button>
                      <button type="button" onClick={() => setConfirmingId(null)} className="text-sm text-slate-600">
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      {(source.status === 'ready' || source.status === 'failed') && (
                        <button
                          type="button"
                          aria-label={`Re-index ${source.filename}`}
                          disabled={busy}
                          onClick={() => void run(source.id, () => dispatch(reindexSource(source.id)).unwrap())}
                          className="text-sm text-indigo-600"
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
                        className="text-sm text-red-600"
                      >
                        Delete
                      </button>
                    </>
                  ))}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}