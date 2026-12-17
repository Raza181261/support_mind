'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { clearQuery, oauthErrorMessage, readQueryParam } from '@/lib/oauth';
import type { Account } from '@/lib/types';
import { GoogleButton } from '../auth/GoogleButton';
import { useGoogleEnabled } from '../auth/useProviders';

export function AccountView() {
  const googleEnabled = useGoogleEnabled();
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ account: Account }>('/api/account');
      setAccount(data.account);
    } catch (err) {
      setError((err as Error).message || 'Could not load your account');
    }
  }, []);

  // Coming back from Google: ?google=linked after success, or ?error=<code> after a problem
  useEffect(() => {
    if (readQueryParam('google') === 'linked') setNotice('Google connected.');
    const message = oauthErrorMessage(readQueryParam('error'));
    if (message) setError(message);
    clearQuery();
    void load();
  }, [load]);

  async function disconnect() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/account/google', { method: 'DELETE' });
      setConfirming(false);
      setNotice(null);
      await load();
    } catch (err) {
      setError((err as Error).message || 'Could not disconnect Google');
    } finally {
      setBusy(false);
    }
  }

  const linked = account?.google.linked ?? false;

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="border-b border-slate-200 pb-5">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-teal-700">
          Support workspace
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
          Account
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Manage your profile and connected sign-in methods.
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
      {notice && (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800"
        >
          {notice}
        </p>
      )}

      {!account ? (
        error ? null : (
          <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm">
            Loading…
          </p>
        )
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-4 border-b border-slate-200 bg-slate-50/70 px-5 py-5 sm:px-7">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-teal-700 text-lg font-bold text-white shadow-sm">
              {account.email?.charAt(0).toUpperCase() ?? 'U'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Account profile
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Your sign-in and security details
              </p>
            </div>
            <span className="rounded-full bg-teal-100 px-3 py-1 text-xs font-semibold capitalize text-teal-800 ring-1 ring-inset ring-teal-200">
              {account.role}
            </span>
          </div>

          <div className="p-5 sm:p-7">
            <dl className="divide-y divide-slate-100">
              <div className="grid gap-1 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:items-center sm:gap-6">
                <dt className="text-sm font-medium text-slate-500">Email</dt>
                <dd className="break-all text-sm font-semibold text-slate-900">
                  {account.email ?? 'Not set'}
                </dd>
              </div>
              <div className="grid gap-1 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:items-center sm:gap-6">
                <dt className="text-sm font-medium text-slate-500">Role</dt>
                <dd>
                  <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">
                    {account.role}
                  </span>
                </dd>
              </div>
              <div className="grid gap-1 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:items-center sm:gap-6">
                <dt className="text-sm font-medium text-slate-500">Password</dt>
                <dd>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                      account.hasPassword
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    <span
                      className={`size-1.5 rounded-full ${
                        account.hasPassword ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                    />
                    {account.hasPassword ? 'Set' : 'Not set'}
                  </span>
                </dd>
              </div>
              <div className="grid gap-1 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:items-center sm:gap-6">
                <dt className="text-sm font-medium text-slate-500">Google</dt>
                <dd data-testid="google-status">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                      linked
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <span
                      className={`size-1.5 rounded-full ${
                        linked ? 'bg-emerald-500' : 'bg-slate-400'
                      }`}
                    />
                    {linked ? 'Connected' : 'Not connected'}
                  </span>
                </dd>
              </div>
            </dl>

            <div className="mt-5 border-t border-slate-100 pt-5">
              {!linked && googleEnabled && (
                <GoogleButton
                  path="/api/auth/google/link-start"
                  auth
                  label="Connect Google"
                  onError={setError}
                />
              )}
              {!linked && !googleEnabled && (
                <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                  Google sign-in is not set up on this server.
                </p>
              )}

              {linked && !account.hasPassword && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
                  You have no password, so Google is your only way to sign in
                  and it cannot be disconnected.
                </p>
              )}
              {linked && account.hasPassword && (
                <div className="flex flex-wrap items-center gap-3">
                  {confirming ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void disconnect()}
                        className="cursor-pointer rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-red-900 active:bg-red-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Confirm disconnect
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirming(false)}
                        className="cursor-pointer rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirming(true)}
                      className="cursor-pointer rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-red-700 transition hover:border-red-900 hover:bg-red-900 hover:text-white active:bg-red-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
                    >
                      Disconnect Google
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}