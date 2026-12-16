'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { clearQuery, oauthErrorMessage, readQueryParam } from '@/lib/oauth';
import { useAppDispatch } from '@/store/hooks';
import { Field } from './Field';
import { GoogleButton } from './GoogleButton';
import { registerCompany } from './authSlice';
import { useGoogleEnabled } from './useProviders';

export function RegisterForm() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const googleEnabled = useGoogleEnabled();
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const message = oauthErrorMessage(readQueryParam('error'));
    if (message) {
      setError(message);
      clearQuery();
    }
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await dispatch(registerCompany({ companyName, email, password })).unwrap();
      router.push('/dashboard');
    } catch (err) {
      setError((err as Error).message || 'Could not create the account');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">Create your company</h1>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field id="company" label="Company name" required value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
        <Field id="email" label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field id="password" label="Password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <p className="text-xs text-slate-500">At least 8 characters.</p>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Create account
        </button>
      </form>

      {googleEnabled && (
        <div className="space-y-2">
          <p className="text-center text-xs text-slate-500">or use your Google account (no password needed)</p>
          <GoogleButton
            path="/api/auth/google/start"
            body={{ intent: 'register', companyName: companyName.trim() }}
            label="Sign up with Google"
            disabled={companyName.trim().length < 2}
            onError={setError}
          />
          <p className="text-xs text-slate-500">Enter your company name above first.</p>
        </div>
      )}

      <p className="text-sm text-slate-600">
        Already registered?{' '}
        <a href="/login" className="text-indigo-600 underline">
          Log in
        </a>
      </p>
    </main>
  );
}