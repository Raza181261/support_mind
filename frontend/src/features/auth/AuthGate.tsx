"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useSessionBootstrap, useTokenRefresh } from "./useSession";

export function FullPageMessage({ text }: { text: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center text-slate-500">
      {text}
    </div>
  );
}

// Protects pages that need a login
export function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const status = useSessionBootstrap();
  useTokenRefresh(status === "authenticated");

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
  }, [status, router]);

  if (status !== "authenticated") return <FullPageMessage text="Loading…" />;
  return <>{children}</>;
}

// The opposite: login and register pages send logged-in users to the dashboard
export function GuestOnly({ children }: { children: ReactNode }) {
  const router = useRouter();
  const status = useSessionBootstrap();

  useEffect(() => {
    if (status === "authenticated") router.replace("/dashboard");
  }, [status, router]);

  if (status !== "unauthenticated") return <FullPageMessage text="Loading…" />;
  return <>{children}</>;
}
