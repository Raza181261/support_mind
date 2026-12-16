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
      className="w-full rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 disabled:opacity-50"
    >
      {label}
    </button>
  );
}
