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
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <header>
        <h1 className="text-xl font-semibold">Knowledge base</h1>
        <p className="text-sm text-slate-600">The documents your AI assistant uses to answer customers.</p>
      </header>

      {error && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
          {error}{' '}
          <button type="button" className="underline" onClick={() => void dispatch(fetchSources())}>
            Retry
          </button>
        </p>
      )}

      {canManage ? (
        <UploadForm />
      ) : (
        <p className="text-sm text-slate-500">Only admins can upload or remove documents.</p>
      )}
      <SourceList canManage={canManage} />
      <KnowledgeSearch />
    </div>
  );
}