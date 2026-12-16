"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { logout } from "@/features/auth/authSlice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";

export function DashboardShell({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const user = useAppSelector((s) => s.auth.user);
  const connected = useAppSelector((s) => s.conversations.connected);

  async function onLogout() {
    await dispatch(logout());
    router.replace("/login");
  }

  return (
    <div className="min-h-screen">
      <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4">
        <nav className="flex items-center gap-4">
          <span className="font-semibold text-indigo-600">SupportMind</span>
          <Link href="/dashboard" className="text-sm text-slate-700">
            Inbox
          </Link>
          <Link href="/dashboard/tickets" className="text-sm text-slate-700">
            Tickets
          </Link>
          <Link href="/dashboard/knowledge" className="text-sm text-slate-700">
            Knowledge
          </Link>
          <Link href="/dashboard/account" className="text-sm text-slate-700">
            Account
          </Link>
          {user?.role === "admin" && (
            <>
              <Link href="/dashboard/ai" className="text-sm text-slate-700">
                AI assistant
              </Link>
              <Link
                href="/dashboard/settings"
                className="text-sm text-slate-700"
              >
                Settings
              </Link>
            </>
          )}
        </nav>
        <div className="flex items-center gap-4 text-sm">
          <span className="flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${connected ? "bg-green-500" : "bg-slate-300"}`}
            />
            {connected ? "Live" : "Offline"}
          </span>
          <span className="text-slate-600">{user?.email}</span>
          <button
            type="button"
            onClick={onLogout}
            className="text-slate-700 underline"
          >
            Log out
          </button>
        </div>
      </header>
      {children}
    </div>
  );
}
