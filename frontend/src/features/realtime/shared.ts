// The small part of a socket we use (lets tests pass a fake one)
export type SocketLike = {
  on(event: string, handler: (...args: any[]) => void): unknown;
  off(event: string, handler: (...args: any[]) => void): unknown;
  connect(): unknown;
};

export const TYPING_TIMEOUT_MS = 5000;
// The assistant needs longer (a model call). If its worker dies, the indicator still clears itself.
export const ASSISTANT_TIMEOUT_MS = 60_000;

export const isAuthError = (error: { message?: string }) =>
  /token|authentication/i.test(error.message ?? '');

// "Typing…" must switch off by itself: if the other side's browser closes (or a worker dies),
// no "stopped" signal would ever arrive.
export function createTypingTracker(
  onChange: (key: string, isTyping: boolean) => void,
  timeoutMs: number = TYPING_TIMEOUT_MS
) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  return {
    update(key: string, isTyping: boolean) {
      clearTimeout(timers.get(key));
      timers.delete(key);
      onChange(key, isTyping);
      if (isTyping) {
        timers.set(
          key,
          setTimeout(() => {
            timers.delete(key);
            onChange(key, false);
          }, timeoutMs)
        );
      }
    },
    clear() {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    },
  };
}