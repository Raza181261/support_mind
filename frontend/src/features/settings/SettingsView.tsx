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
    return <p className="p-6 text-slate-600">Only admins can manage settings.</p>;
  }

  const widgetUrl = widgetKey ? `${window.location.origin}/chat/${widgetKey}` : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      {error && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-2 font-semibold">Chat widget</h2>
        {widgetUrl ? (
          <>
            <p className="mb-2 text-sm text-slate-600">Share this link with your customers:</p>
            <a data-testid="widget-link" href={widgetUrl} target="_blank" rel="noreferrer" className="break-all text-sm text-indigo-600 underline">
              {widgetUrl}
            </a>
            <p className="mb-1 mt-4 text-sm text-slate-600">Or embed it in your website:</p>
            <pre className="overflow-x-auto rounded-md bg-slate-100 p-3 text-xs">
              {`<iframe src="${widgetUrl}" width="380" height="560" style="border:0"></iframe>`}
            </pre>
          </>
        ) : (
          <p className="text-sm text-slate-500">Loading…</p>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 font-semibold">Team</h2>
        <ul className="divide-y divide-slate-100">
          {staff.map((member) => (
            <li key={member.id} className="flex items-center justify-between py-2 text-sm">
              <span>
                {member.email} <span className="text-slate-500">({member.role})</span>
              </span>
              <button
                type="button"
                aria-label={`Remove ${member.email}`}
                disabled={member.id === user?.id}
                onClick={() => void removeMember(member.id)}
                className="text-red-600 disabled:text-slate-300"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>

        <form onSubmit={addMember} className="mt-4 grid gap-3 border-t border-slate-100 pt-4">
          <Field id="member-email" label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field id="member-password" label="Password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <div>
            <label htmlFor="member-role" className="mb-1 block text-sm font-medium text-slate-700">
              Role
            </label>
            <select
              id="member-role"
              value={role}
              onChange={(e) => setRole(e.target.value as 'agent' | 'admin')}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="agent">agent</option>
              <option value="admin">admin</option>
            </select>
          </div>
          <button type="submit" className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white">
            Add team member
          </button>
        </form>
      </section>
    </div>
  );
}