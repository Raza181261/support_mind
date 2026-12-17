import { once } from 'events';
import type { AddressInfo } from 'net';
import { describe, it, expect, afterEach } from 'vitest';
import { startHealthServer } from './workerHealth';

const open: Array<{ close: () => Promise<void> }> = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((health) => health.close()));
});

async function start(ready: () => Promise<void>) {
  const health = startHealthServer({ port: 0, ready });
  open.push(health);
  await once(health.server, 'listening');
  return `http://localhost:${(health.server.address() as AddressInfo).port}`;
}

describe('worker health server (unit)', () => {
  it('says "alive" as long as the process runs, even when its dependencies are down', async () => {
    const base = await start(async () => {
      throw new Error('redis down');
    });

    const res = await fetch(`${base}/live`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('says "ready" only when the check passes, and never leaks the reason it failed', async () => {
    let healthy = true;
    const base = await start(async () => {
      if (!healthy) throw new Error('password authentication failed for user supportmind');
    });

    expect((await fetch(`${base}/ready`)).status).toBe(200);

    healthy = false;
    const res = await fetch(`${base}/ready`);
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain('password');
  });

  it('answers 404 to anything else', async () => {
    const base = await start(async () => undefined);

    expect((await fetch(`${base}/anything`)).status).toBe(404);
  });
});