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
    <div className="mx-auto max-w-2xl space-y-4 p-6">
      <h1 className="text-xl font-semibold">Account</h1>

      {error && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-800">
          {notice}
        </p>
      )}

      {!account ? (
        error ? null : <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
          <dl className="divide-y divide-slate-100 text-sm">
            <div className="flex justify-between py-2">
              <dt className="text-slate-500">Email</dt>
              <dd>{account.email}</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-slate-500">Role</dt>
              <dd>{account.role}</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-slate-500">Password</dt>
              <dd>{account.hasPassword ? 'Set' : 'Not set'}</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-slate-500">Google</dt>
              <dd data-testid="google-status">{linked ? 'Connected' : 'Not connected'}</dd>
            </div>
          </dl>

          {!linked && googleEnabled && (
            <GoogleButton path="/api/auth/google/link-start" auth label="Connect Google" onError={setError} />
          )}
          {!linked && !googleEnabled && (
            <p className="text-sm text-slate-500">Google sign-in is not set up on this server.</p>
          )}

          {linked && !account.hasPassword && (
            <p className="text-sm text-slate-500">
              You have no password, so Google is your only way to sign in and it cannot be disconnected.
            </p>
          )}
          {linked && account.hasPassword && (
            <div className="flex items-center gap-3">
              {confirming ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void disconnect()}
                    className="text-sm text-red-600"
                  >
                    Confirm disconnect
                  </button>
                  <button type="button" onClick={() => setConfirming(false)} className="text-sm text-slate-600">
                    Cancel
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirming(true)} className="text-sm text-red-600">
                  Disconnect Google
                </button>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}