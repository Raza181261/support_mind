"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { clearQuery, oauthErrorMessage, readQueryParam } from "@/lib/oauth";
import { useAppDispatch } from "@/store/hooks";
import { Field } from "./Field";
import { GoogleButton } from "./GoogleButton";
import { login } from "./authSlice";
import { useGoogleEnabled } from "./useProviders";

export function LoginForm() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const googleEnabled = useGoogleEnabled();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Coming back from Google with a problem: the address holds a short code, like ?error=not_linked
  useEffect(() => {
    const message = oauthErrorMessage(readQueryParam("error"));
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
      await dispatch(login({ email, password })).unwrap();
      router.push("/dashboard");
    } catch (err) {
      setError((err as Error).message || "Login failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">Log in to SupportMind</h1>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field
          id="email"
          label="Email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          id="password"
          label="Password"
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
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
          Log in
        </button>
      </form>

      {googleEnabled && (
        <div className="space-y-3">
          <p className="text-center text-xs text-slate-500">or</p>
          <GoogleButton
            path="/api/auth/google/start"
            body={{ intent: "login" }}
            label="Continue with Google"
            onError={setError}
          />
        </div>
      )}

      <p className="text-sm text-slate-600">
        New here?{" "}
        <a href="/register" className="text-indigo-600 underline">
          Create your company
        </a>
      </p>
    </main>
  );
}
