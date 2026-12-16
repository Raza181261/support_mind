'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '@/lib/api';
import type { AiSettings } from '@/lib/types';
import { useAppSelector } from '@/store/hooks';
import { Field } from '../auth/Field';

type Form = { enabled: boolean; minConfidence: string; minMatchScore: string; maxPassages: string };

const toForm = (settings: AiSettings): Form => ({
  enabled: settings.enabled,
  minConfidence: String(settings.minConfidence),
  minMatchScore: String(settings.minMatchScore),
  maxPassages: String(settings.maxPassages),
});

const toNumber = (text: string) => (text.trim() === '' ? NaN : Number(text));

// Returns the settings to save, or a sentence explaining what is wrong
function readForm(form: Form): AiSettings | string {
  const minConfidence = toNumber(form.minConfidence);
  const minMatchScore = toNumber(form.minMatchScore);
  const maxPassages = toNumber(form.maxPassages);

  if (!(minMatchScore >= 0 && minMatchScore <= 1)) return 'Minimum match must be a number from 0 to 1.';
  if (!(minConfidence >= 0 && minConfidence <= 1)) return 'Minimum confidence must be a number from 0 to 1.';
  if (!Number.isInteger(maxPassages) || maxPassages < 1 || maxPassages > 8) {
    return 'Passages the AI reads must be a whole number from 1 to 8.';
  }
  return { enabled: form.enabled, minConfidence, minMatchScore, maxPassages };
}

export function AiSettingsView() {
  const isAdmin = useAppSelector((s) => s.auth.user?.role === 'admin');
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;

    apiFetch<{ settings: AiSettings }>('/api/ai/settings')
      .then(({ settings }) => {
        if (!cancelled) setForm(toForm(settings));
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });

    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  function update(patch: Partial<Form>) {
    setForm((current) => (current ? { ...current, ...patch } : current));
    setSaved(false);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;

    const settings = readForm(form);
    if (typeof settings === 'string') {
      setError(settings);
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const result = await apiFetch<{ settings: AiSettings }>('/api/ai/settings', { method: 'PUT', body: settings });
      setForm(toForm(result.settings));
      setSaved(true);
    } catch (err) {
      setError((err as Error).message || 'Could not save the settings');
    } finally {
      setSaving(false);
    }
  }

  if (!isAdmin) return <p className="p-6 text-slate-600">Only admins can change the AI settings.</p>;

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-6">
      <header>
        <h1 className="text-xl font-semibold">AI assistant</h1>
        <p className="text-sm text-slate-600">
          Decide when the assistant may answer on its own. When it is unsure, it hands the chat to your team.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {!form ? (
        error ? null : <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-5 rounded-lg border border-slate-200 bg-white p-4">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={form.enabled} onChange={(e) => update({ enabled: e.target.checked })} />
            AI assistant is switched on
          </label>

          <div>
            <Field
              id="min-match"
              label="Minimum match"
              type="number"
              step="0.05"
              value={form.minMatchScore}
              onChange={(e) => update({ minMatchScore: e.target.value })}
            />
            <p className="mt-1 text-xs text-slate-500">
              How close a passage of your documents must be to the question (0 to 1). Higher is safer: the AI hands
              over more often. Use the search box on the Knowledge page to see real scores.
            </p>
          </div>

          <div>
            <Field
              id="min-confidence"
              label="Minimum confidence"
              type="number"
              step="0.05"
              value={form.minConfidence}
              onChange={(e) => update({ minConfidence: e.target.value })}
            />
            <p className="mt-1 text-xs text-slate-500">How sure the AI must say it is before it answers (0 to 1).</p>
          </div>

          <div>
            <Field
              id="max-passages"
              label="Passages the AI reads"
              type="number"
              step="1"
              value={form.maxPassages}
              onChange={(e) => update({ maxPassages: e.target.value })}
            />
            <p className="mt-1 text-xs text-slate-500">How many passages of your documents it gets for each question (1 to 8).</p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              Save settings
            </button>
            {saved && (
              <span role="status" className="text-sm text-green-700">
                Settings saved.
              </span>
            )}
          </div>
        </form>
      )}
    </div>
  );
}