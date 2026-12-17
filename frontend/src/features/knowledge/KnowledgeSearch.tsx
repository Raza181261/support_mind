'use client';

import { useState, type FormEvent } from 'react';
import { apiFetch } from '@/lib/api';
import type { SearchResult } from '@/lib/types';

export function KnowledgeSearch() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const question = query.trim();
    if (!question) return;

    setSearching(true);
    setError(null);
    setResults(null);
    try {
      const data = await apiFetch<{ results: SearchResult[] }>('/api/knowledge/search', {
        method: 'POST',
        body: { query: question, limit: 5 },
      });
      setResults(data.results);
    } catch (err) {
      setError((err as Error).message || 'Search failed');
    } finally {
      setSearching(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-5 flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            className="size-5"
          >
            <circle
              cx="10.75"
              cy="10.75"
              r="6.25"
              stroke="currentColor"
              strokeWidth="1.7"
            />
            <path
              d="m15.5 15.5 4 4M8.25 10.75h5M10.75 8.25v5"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.7"
            />
          </svg>
        </span>
        <div>
          <h2 className="font-semibold tracking-tight text-slate-900">
            Test your knowledge base
          </h2>
          <p className="mt-1 text-sm leading-5 text-slate-600">
            Ask a question the way a customer would. You will see the passages
            the AI can use to answer it.
          </p>
        </div>
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-2 sm:flex-row">
        <div className="min-w-0 flex-1">
          <label htmlFor="kb-question" className="sr-only">
            Ask a question
          </label>
          <input
            id="kb-question"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="How long do I have to return an item?"
            className="h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
        </div>
        <button
          type="submit"
          disabled={searching || !query.trim()}
          className="h-12 cursor-pointer rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-900 active:bg-teal-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:shrink-0"
        >
          Search
        </button>
      </form>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      {results && results.length === 0 && (
        <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
          No matching passages found.
        </p>
      )}
      {results && results.length > 0 && (
        <ol data-testid="search-results" className="mt-5 space-y-3">
          {results.map((result) => (
            <li
              key={result.chunkId}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <p className="mb-2 flex justify-between gap-3 text-xs text-slate-500">
                <span className="truncate font-semibold text-slate-700">
                  {result.title}
                </span>
                <span className="shrink-0">
                  match {result.score.toFixed(2)}
                </span>
              </p>
              <p className="whitespace-pre-wrap text-sm leading-6 text-slate-800">
                {result.content}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}