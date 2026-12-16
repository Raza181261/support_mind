// Reads the expiry date from a JWT. This is NOT verification (the server does that);
// we only need the time to know when to refresh.
export function getTokenExpiry(token: string): number | null {
  try {
    const payload = token.split(".")[1];
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const { exp } = JSON.parse(json) as { exp?: number };
    return typeof exp === "number" ? exp * 1000 : null;
  } catch {
    return null;
  }
}

const REFRESH_EARLY_MS = 60_000;
const MIN_DELAY_MS = 5_000;
const FALLBACK_DELAY_MS = 60_000;

// How long to wait before refreshing: one minute before expiry, never sooner than 5 seconds.
export function msUntilRefresh(
  token: string | null,
  now: number = Date.now(),
): number {
  const expiry = token ? getTokenExpiry(token) : null;
  if (expiry === null) return FALLBACK_DELAY_MS;
  return Math.max(expiry - now - REFRESH_EARLY_MS, MIN_DELAY_MS);
}
