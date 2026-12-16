import { describe, it, expect, vi, afterEach } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function loadEnv() {
  vi.resetModules();
  return (await import('./env')).env;
}

describe('deployment settings (unit)', () => {
  it('keeps cookies Secure in production, unless told otherwise for plain-HTTP testing', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('COOKIE_SECURE', '');
    expect((await loadEnv()).cookieSecure).toBe(true);

    vi.stubEnv('COOKIE_SECURE', 'false');
    expect((await loadEnv()).cookieSecure).toBe(false);

    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('COOKIE_SECURE', '');
    expect((await loadEnv()).cookieSecure).toBe(false);

    vi.stubEnv('COOKIE_SECURE', 'true');
    expect((await loadEnv()).cookieSecure).toBe(true);
  });

  it('reads where the workers run, which ones, and how many proxies to trust', async () => {
    const defaults = await loadEnv();
    expect(defaults).toMatchObject({ workersInApi: true, workerTypes: ['ingestion', 'ai', 'automation'], trustProxy: 0 });

    vi.stubEnv('WORKERS_IN_API', 'false');
    vi.stubEnv('WORKER_TYPES', 'ai, ingestion');
    vi.stubEnv('TRUST_PROXY', '1');
    expect(await loadEnv()).toMatchObject({ workersInApi: false, workerTypes: ['ai', 'ingestion'], trustProxy: 1 });
  });
});