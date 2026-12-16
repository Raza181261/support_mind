import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { setAccessToken } from '@/lib/tokenStore';



// No test opens a real WebSocket
vi.mock('@/lib/socket', () => ({
  
  getSocket: vi.fn(() => ({
    connected: false,
    on: vi.fn(),
    off: vi.fn(),
    emit: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  })),
  closeSocket: vi.fn(),
  joinConversation: vi.fn(async () => undefined),
  emitTyping: vi.fn(),
}));

vi.mock('next/link', () => import('./nextLinkMock'));
vi.mock('@/lib/navigate', () => ({ navigate: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
  setAccessToken(null);
});