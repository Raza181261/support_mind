"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { logout } from "@/features/auth/authSlice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";

export function DashboardShell({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const pathname = usePathname();
  const user = useAppSelector((s) => s.auth.user);
  const connected = useAppSelector((s) => s.conversations.connected);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);
  const links = [
    { href: "/dashboard", label: "Inbox" },
    { href: "/dashboard/tickets", label: "Tickets" },
    { href: "/dashboard/knowledge", label: "Knowledge" },
    { href: "/dashboard/account", label: "Account" },
    ...(user?.role === "admin"
      ? [
          { href: "/dashboard/ai", label: "AI assistant" },
          { href: "/dashboard/settings", label: "Settings" },
        ]
      : []),
  ];

  useEffect(() => {
    if (!profileOpen) return;

    function onPointerDown(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !profileRef.current?.contains(event.target)
      ) {
        setProfileOpen(false);
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setProfileOpen(false);
        profileButtonRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [profileOpen]);

  async function onLogout() {
    setProfileOpen(false);
    await dispatch(logout());
    router.replace("/login");
  }

  return (
    <div className="min-h-screen">
      <header className="grid min-h-16 grid-cols-[auto_1fr] items-center gap-x-3 gap-y-3 border-b border-slate-200 bg-white px-4 py-3 shadow-sm sm:px-6 md:flex md:justify-between md:gap-6 md:py-0">
        <Link
          href="/dashboard"
          className="flex w-fit items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 md:order-1"
        >
          <span className="flex size-9 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm">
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
          <span className="whitespace-nowrap text-sm font-bold tracking-tight text-slate-900">
            SupportMind
          </span>
        </Link>

        <div className="flex min-w-0 items-center justify-self-end gap-2 sm:gap-3 md:order-3">
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-semibold ${
              connected
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-slate-200 bg-slate-100 text-slate-600"
            }`}
          >
            <span
              className={`size-2 rounded-full ${connected ? "bg-emerald-500" : "bg-slate-400"}`}
            />
            {connected ? "Live" : "Offline"}
          </span>
          <div ref={profileRef} className="relative">
            <button
              ref={profileButtonRef}
              type="button"
              aria-label="Profile menu"
              aria-haspopup="menu"
              aria-expanded={profileOpen}
              aria-controls="profile-menu"
              onClick={() => setProfileOpen((open) => !open)}
              className="flex size-10 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 transition hover:bg-slate-200 hover:text-slate-950 active:bg-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                className="size-5"
              >
                <circle
                  cx="12"
                  cy="8"
                  r="3.25"
                  stroke="currentColor"
                  strokeWidth="1.7"
                />
                <path
                  d="M5.5 20v-1.25a6.5 6.5 0 0 1 13 0V20"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="1.7"
                />
              </svg>
            </button>
            {profileOpen && (
              <div
                id="profile-menu"
                role="menu"
                aria-label="Profile menu"
                className="absolute right-0 top-full z-50 mt-2 w-64 origin-top-right rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
              >
                <div
                  role="presentation"
                  className="flex items-center gap-3 border-b border-slate-100 px-3 py-3"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-teal-100 text-sm font-bold text-teal-800">
                    {user?.email?.charAt(0).toUpperCase() ?? "U"}
                  </span>
                  <span className="min-w-0 truncate text-sm font-medium text-slate-800">
                    {user?.email ?? "Account"}
                  </span>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={onLogout}
                  className="mt-1 flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-inset"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    className="size-4"
                  >
                    <path
                      d="M10 17l5-5-5-5M15 12H3m9-8h5a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-5"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.7"
                    />
                  </svg>
                  Log out
                </button>
              </div>
            )}
          </div>
        </div>

        <nav
          aria-label="Main navigation"
          className="col-span-2 flex min-w-0 items-center gap-1 overflow-x-auto md:order-2 md:col-span-1 md:mx-4 md:flex-1"
        >
          {links.map(({ href, label }) => {
            const active =
              pathname === href ||
              (href !== "/dashboard" && pathname.startsWith(`${href}/`));
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 ${
                  active
                    ? "bg-teal-50 text-teal-800"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </header>
      {children}
    </div>
  );
}
