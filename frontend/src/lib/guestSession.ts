import { getTokenExpiry } from "./jwt";

const storageKey = (widgetKey: string) => `supportmind:guest:${widgetKey}`;

export function loadGuestToken(widgetKey: string): string | null {
  try {
    const token = localStorage.getItem(storageKey(widgetKey));
    if (!token) return null;
    const expiry = getTokenExpiry(token);
    if (expiry === null || expiry <= Date.now()) {
      localStorage.removeItem(storageKey(widgetKey));
      return null;
    }
    return token;
  } catch {
    return null;
  }
}

export function saveGuestToken(widgetKey: string, token: string): void {
  try {
    localStorage.setItem(storageKey(widgetKey), token);
  } catch {
    // storage can be blocked; the chat still works until the page is closed
  }
}

export function clearGuestToken(widgetKey: string): void {
  try {
    localStorage.removeItem(storageKey(widgetKey));
  } catch {
    // nothing to clear
  }
}
