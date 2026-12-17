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

  if (!isAdmin) {
    return (
      <p className="m-4 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm sm:m-6">
        Only admins can change the AI settings.
      </p>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="border-b border-slate-200 pb-5">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-teal-700">
          Support workspace
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
          AI assistant
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          Decide when the assistant may answer on its own. When it is unsure, it hands the chat to your team.
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      {!form ? (
        error ? null : (
          <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm">
            Loading…
          </p>
        )
      ) : (
        <form
          onSubmit={onSubmit}
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
        >
          <div className="p-5 sm:p-7">
            <div className="mb-6 flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  className="size-5"
                >
                  <path
                    d="M12 3.75v2.5m0 11.5v2.5M20.25 12h-2.5m-11.5 0h-2.5m14.1-5.85-1.77 1.77m-8.16 8.16-1.77 1.77m11.7 0-1.77-1.77m-8.16-8.16L6.15 6.15"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeWidth="1.7"
                  />
                  <circle
                    cx="12"
                    cy="12"
                    r="4.25"
                    stroke="currentColor"
                    strokeWidth="1.7"
                  />
                </svg>
              </span>
              <div>
                <h2 className="font-semibold tracking-tight text-slate-900">
                  Assistant configuration
                </h2>
                <p className="mt-1 text-sm leading-5 text-slate-600">
                  Tune when the AI answers and when it hands a conversation to
                  your team.
                </p>
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 transition hover:border-teal-200 hover:bg-teal-50/50 sm:px-5">
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-slate-900">
                  AI assistant is switched on
                </span>
                <span className="mt-1 block text-xs leading-5 text-slate-500">
                  Turn this off to have every customer chat handled by your
                  team.
                </span>
              </span>
              <input
                type="checkbox"
                aria-label="AI assistant is switched on"
                checked={form.enabled}
                onChange={(e) => update({ enabled: e.target.checked })}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className="relative h-6 w-11 shrink-0 rounded-full bg-slate-300 transition-colors after:absolute after:left-1 after:top-1 after:size-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform after:content-[''] peer-checked:bg-teal-700 peer-checked:after:translate-x-5 peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-teal-600 peer-focus-visible:ring-offset-2"
              />
            </label>

            <div className="mt-6 grid gap-5 md:grid-cols-2">
              <div className="md:col-span-2">
                <Field
                  id="min-match"
                  label="Minimum match"
                  type="number"
                  step="0.05"
                  value={form.minMatchScore}
                  onChange={(e) => update({ minMatchScore: e.target.value })}
                />
                <p className="mt-2 text-xs leading-5 text-slate-500">
                  How close a passage of your documents must be to the question
                  (0 to 1). Higher is safer: the AI hands over more often. Use
                  the search box on the Knowledge page to see real scores.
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
                <p className="mt-2 text-xs leading-5 text-slate-500">
                  How sure the AI must say it is before it answers (0 to 1).
                </p>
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
                <p className="mt-2 text-xs leading-5 text-slate-500">
                  How many passages of your documents it gets for each question
                  (1 to 8).
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 border-t border-slate-200 bg-slate-50/70 px-5 py-4 sm:px-7">
            <button
              type="submit"
              disabled={saving}
              className="h-11 cursor-pointer rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-900 active:bg-teal-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Save settings
            </button>
            {saved && (
              <span
                role="status"
                className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-800"
              >
                <span className="size-1.5 rounded-full bg-emerald-500" />
                Settings saved.
              </span>
            )}
          </div>
        </form>
      )}
    </div>
  );
}