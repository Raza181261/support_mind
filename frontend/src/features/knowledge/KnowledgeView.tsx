'use client';

import { useEffect } from 'react';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { fetchSources } from './knowledgeSlice';
import { KnowledgeSearch } from './KnowledgeSearch';
import { SourceList } from './SourceList';
import { UploadForm } from './UploadForm';

export function KnowledgeView({ pollMs = 3000 }: { pollMs?: number }) {
  const dispatch = useAppDispatch();
  const role = useAppSelector((s) => s.auth.user?.role);
  const { items, error } = useAppSelector((s) => s.knowledge);
  const canManage = role === 'admin';

  // Documents still being processed change on their own, so we keep checking until none are left
  const inProgress = items.some((s) => s.status === 'pending' || s.status === 'processing');

  useEffect(() => {
    void dispatch(fetchSources());
  }, [dispatch]);

  useEffect(() => {
    if (!inProgress) return;
    const timer = setInterval(() => void dispatch(fetchSources()), pollMs);
    return () => clearInterval(timer);
  }, [inProgress, pollMs, dispatch]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="border-b border-slate-200 pb-5">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-teal-700">
          Support workspace
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
          Knowledge base
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          The documents your AI assistant uses to answer customers.
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}{' '}
          <button
            type="button"
            className="cursor-pointer rounded font-semibold underline underline-offset-2 hover:text-red-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
            onClick={() => void dispatch(fetchSources())}
          >
            Retry
          </button>
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-start">
        <div className="space-y-6">
          {canManage ? (
            <UploadForm />
          ) : (
            <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-500 shadow-sm">
              Only admins can upload or remove documents.
            </p>
          )}
          <SourceList canManage={canManage} />
        </div>
        <KnowledgeSearch />
      </div>
    </div>
  );
}