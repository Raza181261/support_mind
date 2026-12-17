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
  const [forgotPasswordMessage, setForgotPasswordMessage] = useState(false);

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
    <main className="grid min-h-screen bg-slate-50 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)]">
      <section className="flex min-h-screen items-center justify-center px-5 py-12 sm:px-8 lg:px-12">
        <div className="w-full max-w-md">
          <div className="mb-7 inline-flex items-center gap-2.5 rounded-full border border-teal-100 bg-white px-3 py-2 shadow-sm">
            <span className="flex size-8 items-center justify-center rounded-xl bg-teal-600 text-white">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                className="size-5"
              >
                <path
                  d="M5 17.5 9.2 6.8a1 1 0 0 1 1.86 0l4.22 10.7M7.1 13h7.1M16.5 8.5h2.25A2.25 2.25 0 0 1 21 10.75v4.5a2.25 2.25 0 0 1-2.25 2.25H16.5"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.8"
                />
              </svg>
            </span>
            <span className="text-sm font-semibold tracking-tight text-slate-800">
              SupportMind
            </span>
          </div>

          <div className="mb-7">
            <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
              Log in to SupportMind
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Manage AI support workflows, tickets, and customer conversations
              in one place.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_12px_40px_-20px_rgba(15,23,42,0.22)] sm:p-8">
            <form onSubmit={onSubmit} className="space-y-5">
              <Field
                id="email"
                label="Email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <div>
                <Field
                  id="password"
                  label="Password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <div className="mt-2 text-right">
                  <button
                    type="button"
                    onClick={() => setForgotPasswordMessage(true)}
                    className="cursor-pointer rounded text-sm font-medium text-teal-700 hover:text-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
                  >
                    Forgot password?
                  </button>
                </div>
              </div>
              {forgotPasswordMessage && (
                <p role="status" className="text-sm leading-5 text-slate-600">
                  Password resets aren’t set up yet. Please contact your
                  company administrator for help.
                </p>
              )}
              {error && (
                <p role="alert" className="text-sm text-red-600">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="h-12 w-full cursor-pointer rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 active:bg-teal-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Log in
              </button>
            </form>

            {googleEnabled && (
              <div className="my-6 flex items-center gap-4">
                <span aria-hidden="true" className="h-px flex-1 bg-slate-200" />
                <p className="text-xs font-medium text-slate-500">or</p>
                <span aria-hidden="true" className="h-px flex-1 bg-slate-200" />
              </div>
            )}

            {googleEnabled && (
              <GoogleButton
                path="/api/auth/google/start"
                body={{ intent: "login" }}
                label="Continue with Google"
                onError={setError}
              />
            )}

            <p className="mt-6 text-center text-sm text-slate-600">
              New here?{" "}
              <a
                href="/register"
                className="cursor-pointer font-semibold text-teal-700 underline decoration-teal-300 underline-offset-4 hover:text-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
              >
                Create your company
              </a>
            </p>
          </div>
        </div>
      </section>

      <aside className="relative hidden min-h-screen overflow-hidden bg-slate-950 px-12 py-16 text-white lg:flex lg:items-center xl:px-20">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(13,148,136,0.32),transparent_48%),radial-gradient(ellipse_at_bottom_left,rgba(30,64,175,0.24),transparent_46%)]"
        />
        <div className="relative mx-auto w-full max-w-xl">
          <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-teal-300/20 bg-teal-300/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-teal-200">
            <span className="size-1.5 rounded-full bg-teal-300" />
            Customer support, reimagined
          </p>
          <h2 className="max-w-lg text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
            Give every customer a faster, more thoughtful answer.
          </h2>
          <p className="mt-5 max-w-lg text-base leading-7 text-slate-300">
            Bring your AI, knowledge, and support team together in one calm,
            connected workspace.
          </p>

          <div className="mt-10 space-y-4">
            <div className="flex gap-4 rounded-2xl border border-white/10 bg-white/[0.06] p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal-300/10 text-teal-200">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="size-5">
                  <path
                    d="m13 2-9 12h7l-1 8 10-13h-7l1-7Z"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                  />
                </svg>
              </span>
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Instant AI responses
                </h3>
                <p className="mt-1 text-sm leading-5 text-slate-300">
                  Resolve common questions around the clock, with less waiting.
                </p>
              </div>
            </div>
            <div className="flex gap-4 rounded-2xl border border-white/10 bg-white/[0.06] p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal-300/10 text-teal-200">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="size-5">
                  <path
                    d="M5 4.75A1.75 1.75 0 0 1 6.75 3h10.5A1.75 1.75 0 0 1 19 4.75v14.5A1.75 1.75 0 0 1 17.25 21H6.75A1.75 1.75 0 0 1 5 19.25V4.75ZM8 7h8M8 11h8M8 15h5"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                  />
                </svg>
              </span>
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Grounded in your knowledge
                </h3>
                <p className="mt-1 text-sm leading-5 text-slate-300">
                  Give answers context from your trusted help content.
                </p>
              </div>
            </div>
            <div className="flex gap-4 rounded-2xl border border-white/10 bg-white/[0.06] p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal-300/10 text-teal-200">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="size-5">
                  <path
                    d="M8 10h8M8 14h4m-7 6 2.2-3.3A8 8 0 1 1 12 20H5Z"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                  />
                </svg>
              </span>
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Smooth human handoff
                </h3>
                <p className="mt-1 text-sm leading-5 text-slate-300">
                  Bring a teammate into the conversation whenever it matters.
                </p>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </main>
  );
}
