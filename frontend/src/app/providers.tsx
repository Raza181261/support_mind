"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Provider } from "react-redux";
import { sessionEnded } from "@/features/auth/authSlice";
import { setUnauthorizedHandler } from "@/lib/api";
import { makeStore, type AppStore } from "@/store/store";

export function Providers({ children }: { children: ReactNode }) {
  const storeRef = useRef<AppStore | null>(null);
  if (storeRef.current === null) storeRef.current = makeStore();
  const store = storeRef.current;

  // If a request proves the session is really over, the whole app learns about it
  useEffect(() => {
    setUnauthorizedHandler(() => store.dispatch(sessionEnded()));
    return () => setUnauthorizedHandler(null);
  }, [store]);

  return <Provider store={store}>{children}</Provider>;
}
