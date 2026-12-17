'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '@/lib/api';
import type { StaffUser } from '@/lib/types';
import { useAppSelector } from '@/store/hooks';
import { Field } from '../auth/Field';

export function SettingsView() {
  const user = useAppSelector((s) => s.auth.user);
  const isAdmin = user?.role === 'admin';

  const [widgetKey, setWidgetKey] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'agent' | 'admin'>('agent');

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;

    Promise.all([
      apiFetch<{ tenant: { widgetKey: string } }>('/api/tenant'),
      apiFetch<{ users: StaffUser[] }>('/api/users'),
    ])
      .then(([tenant, users]) => {
        if (cancelled) return;
        setWidgetKey(tenant.tenant.widgetKey);
        setStaff(users.users);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });

    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  async function addMember(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const { user: created } = await apiFetch<{ user: StaffUser }>('/api/users', {
        method: 'POST',
        body: { email, password, role },
      });
      setStaff((list) => [...list, created]);
      setEmail('');
      setPassword('');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function removeMember(id: string) {
    setError(null);
    try {
      await apiFetch(`/api/users/${id}`, { method: 'DELETE' });
      setStaff((list) => list.filter((member) => member.id !== id));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (!isAdmin) {
    return (
      <p className="m-4 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm sm:m-6">
        Only admins can manage settings.
      </p>
    );
  }

  const widgetUrl = widgetKey ? `${window.location.origin}/chat/${widgetKey}` : null;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="border-b border-slate-200 pb-5">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-teal-700">
          Support workspace
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
          Settings
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Manage your customer chat widget and support team.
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

      <div className="grid gap-6 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] xl:items-start">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                className="size-5"
              >
                <path
                  d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-5.5 4V16A2.5 2.5 0 0 1 4 13.5v-7Z"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.7"
                />
                <path
                  d="M8 9h8M8 12.5h5"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="1.7"
                />
              </svg>
            </span>
            <div>
              <h2 className="font-semibold tracking-tight text-slate-900">
                Chat widget
              </h2>
              <p className="mt-1 text-sm leading-5 text-slate-600">
                Give customers a direct way to reach your AI assistant.
              </p>
            </div>
          </div>

          {widgetUrl ? (
            <div className="space-y-5">
              <div>
                <p className="mb-2 text-sm font-medium text-slate-700">
                  Share this link with your customers:
                </p>
                <a
                  data-testid="widget-link"
                  href={widgetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-teal-800 transition hover:border-teal-300 hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
                >
                  <span className="min-w-0 break-all font-medium">
                    {widgetUrl}
                  </span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    fill="none"
                    className="size-4 shrink-0 text-slate-500 transition group-hover:text-teal-800"
                  >
                    <path
                      d="M11 4h5v5m-1-4-7 7"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.6"
                    />
                    <path
                      d="M14 11v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.6"
                    />
                  </svg>
                </a>
              </div>

              <div>
                <p className="mb-2 text-sm font-medium text-slate-700">
                  Or embed it in your website:
                </p>
                <pre
                  aria-label="Chat widget embed code"
                  className="max-w-full overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-4 text-xs leading-6 text-teal-100"
                >
                  <code className="font-mono">{`<iframe src="${widgetUrl}" width="380" height="560" style="border:0"></iframe>`}</code>
                </pre>
              </div>
            </div>
          ) : (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
              Loading…
            </p>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <header className="mb-5 flex items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  className="size-5"
                >
                  <circle
                    cx="9"
                    cy="8"
                    r="3"
                    stroke="currentColor"
                    strokeWidth="1.7"
                  />
                  <path
                    d="M3.75 19v-1a5.25 5.25 0 0 1 10.5 0v1M16 5.25a3 3 0 0 1 0 5.5m.75 2.25a4.25 4.25 0 0 1 3.5 4.19V19"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                  />
                </svg>
              </span>
              <div>
                <h2 className="font-semibold tracking-tight text-slate-900">
                  Team
                </h2>
                <p className="mt-1 text-sm leading-5 text-slate-600">
                  Manage the people who support your customers.
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
              {staff.length}
            </span>
          </header>

          <ul className="space-y-2">
            {staff.map((member) => (
              <li
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 transition hover:border-teal-200 hover:bg-slate-50"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold uppercase text-slate-700">
                    {member.email.charAt(0)}
                  </span>
                  <span className="min-w-0">
                    <span className="block break-all text-sm font-medium text-slate-900">
                      {member.email}
                    </span>
                    <span className="mt-1 inline-flex rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold capitalize text-teal-800">
                      {member.role}
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${member.email}`}
                  disabled={member.id === user?.id}
                  onClick={() => void removeMember(member.id)}
                  className="cursor-pointer rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 transition hover:border-red-900 hover:bg-red-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400 disabled:hover:bg-slate-50 disabled:hover:text-slate-400"
                >
                  Remove
                </button>
              </li>
            ))}
            {staff.length === 0 && (
              <li className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-sm text-slate-500">
                No team members yet.
              </li>
            )}
          </ul>

          <form
            onSubmit={addMember}
            className="mt-5 space-y-4 border-t border-slate-100 pt-5"
          >
            <h3 className="text-sm font-semibold text-slate-900">
              Add a team member
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="member-email"
                label="Email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Field
                id="member-password"
                label="Password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <div className="sm:col-span-2">
                <label
                  htmlFor="member-role"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Role
                </label>
                <select
                  id="member-role"
                  value={role}
                  onChange={(e) =>
                    setRole(e.target.value as 'agent' | 'admin')
                  }
                  className="h-12 w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 transition hover:border-slate-500 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                >
                  <option value="agent">agent</option>
                  <option value="admin">admin</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              className="h-11 w-full cursor-pointer rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-900 active:bg-teal-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Add team member
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}