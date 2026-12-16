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
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="font-semibold">Test your knowledge base</h2>
      <p className="mb-3 text-sm text-slate-600">
        Ask a question the way a customer would. You will see the passages the AI can use to answer it.
      </p>
      <form onSubmit={onSubmit} className="flex gap-2">
        <div className="flex-1">
          <label htmlFor="kb-question" className="sr-only">
            Ask a question
          </label>
          <input
            id="kb-question"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="How long do I have to return an item?"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={searching || !query.trim()}
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Search
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
      {results && results.length === 0 && (
        <p className="mt-3 text-sm text-slate-500">No matching passages found.</p>
      )}
      {results && results.length > 0 && (
        <ol data-testid="search-results" className="mt-3 space-y-3">
          {results.map((result) => (
            <li key={result.chunkId} className="rounded-md bg-slate-50 p-3">
              <p className="mb-1 flex justify-between text-xs text-slate-500">
                <span>{result.title}</span>
                <span>match {result.score.toFixed(2)}</span>
              </p>
              <p className="whitespace-pre-wrap text-sm">{result.content}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}