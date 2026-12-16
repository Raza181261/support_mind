"use client";

import { useEffect } from "react";
import { ApiError, refreshSession } from "@/lib/api";
import { msUntilRefresh } from "@/lib/jwt";
import { getAccessToken } from "@/lib/tokenStore";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { restoreSession, sessionEnded } from "./authSlice";

// On first load we don't know if we're logged in: ask the server (via the refresh cookie).
export function useSessionBootstrap() {
  const dispatch = useAppDispatch();
  const status = useAppSelector((s) => s.auth.status);

  useEffect(() => {
    if (status === "loading") void dispatch(restoreSession());
  }, [status, dispatch]);

  return status;
}

// Keeps the access token fresh: refresh one minute before it expires.
export function useTokenRefresh(active: boolean) {
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;

    const schedule = (delay: number) => {
      timer = setTimeout(async () => {
        try {
          await refreshSession();
          if (!cancelled) schedule(msUntilRefresh(getAccessToken()));
        } catch (error) {
          if (cancelled) return;
          if (error instanceof ApiError && error.status === 401)
            dispatch(sessionEnded());
          else schedule(10_000); // network trouble: try again shortly
        }
      }, delay);
    };

    schedule(msUntilRefresh(getAccessToken()));
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, dispatch]);
}
