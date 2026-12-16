import { describe, it, expect, vi, afterEach } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function loadApiUrl() {
  vi.resetModules();
  return (await import('./config')).API_URL;
}

describe('API_URL (unit)', () => {
  it('points at the local API in development', async () => {
    expect(await loadApiUrl()).toBe('http://localhost:5000');
  });

  it('uses relative addresses when the API is on the same address as the page', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'same-origin');

    expect(await loadApiUrl()).toBe('');
  });

  it('uses another address when one is given', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');

    expect(await loadApiUrl()).toBe('https://api.example.com');
  });
});