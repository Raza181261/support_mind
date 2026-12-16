import { vi } from 'vitest';

// A stand-in for a socket: tests "receive" server events by calling trigger()
export class FakeSocket {
  private handlers = new Map<string, Set<(...args: any[]) => void>>();
  connect = vi.fn();

  on(event: string, handler: (...args: any[]) => void) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(handler);
    return this;
  }

  off(event: string, handler: (...args: any[]) => void) {
    this.handlers.get(event)?.delete(handler);
    return this;
  }

  trigger(event: string, ...args: unknown[]) {
    this.handlers.get(event)?.forEach((handler) => handler(...args));
  }

  totalListeners() {
    return [...this.handlers.values()].reduce((sum, set) => sum + set.size, 0);
  }
}