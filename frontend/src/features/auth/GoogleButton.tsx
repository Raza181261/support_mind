"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { navigate } from "@/lib/navigate";

type Props = {
  path: string; // /api/auth/google/start, or /api/auth/google/link-start for a logged-in user
  body?: object;
  auth?: boolean;
  label: string;
  disabled?: boolean;
  onError: (message: string) => void;
};

// Asks our server for Google's address (it saves the PKCE secret and the state), then goes there
export function GoogleButton({
  path,
  body,
  auth = false,
  label,
  disabled,
  onError,
}: Props) {
  const [starting, setStarting] = useState(false);

  async function onClick() {
    setStarting(true);
    try {
      const { url } = await apiFetch<{ url: string }>(path, {
        method: "POST",
        body: body ?? {},
        auth,
      });
      navigate(url); // the page leaves, so the button stays disabled
    } catch (err) {
      onError((err as Error).message || "Could not start Google sign-in");
      setStarting(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void onClick()}
      disabled={disabled || starting}
      className="flex h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 shadow-sm transition hover:border-slate-400 hover:bg-slate-100 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-slate-300 disabled:hover:bg-white disabled:active:bg-white"
    >
      <svg aria-hidden="true" viewBox="0 0 48 48" className="size-5">
        <path
          fill="#4285F4"
          d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"
        />
        <path
          fill="#34A853"
          d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"
        />
        <path
          fill="#FBBC05"
          d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.3H5.8a20 20 0 0 0 0 17.8l6.8-5.3Z"
        />
        <path
          fill="#EA4335"
          d="M24 11.9c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 5.8 29.5 4 24 4A20 20 0 0 0 5.8 15.1l6.8 5.3c1.6-4.9 6.1-8.5 11.4-8.5Z"
        />
      </svg>
      <span>{label}</span>
    </button>
  );
}
