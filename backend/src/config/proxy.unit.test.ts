import express from 'express';
import request from 'supertest';
import { describe, it, expect, afterEach } from 'vitest';
import { env } from './env';
import { configureProxy } from './proxy';

afterEach(() => {
  env.trustProxy = 0;
});

// Which address does the API think the client has, when a proxy says "X-Forwarded-For: ..."?
async function ipSeenBy(trustProxy: number, forwardedFor: string): Promise<string> {
  env.trustProxy = trustProxy;
  const app = express();
  configureProxy(app);
  app.get('/ip', (req, res) => {
    res.json({ ip: req.ip });
  });
  const res = await request(app).get('/ip').set('X-Forwarded-For', forwardedFor);
  return res.body.ip as string;
}

describe('configureProxy (unit)', () => {
  it('ignores X-Forwarded-For when no proxy is trusted, so nobody can fake their address', async () => {
    expect(await ipSeenBy(0, '203.0.113.7')).not.toContain('203.0.113.7');
  });

  it('uses the address the trusted proxy reports', async () => {
    expect(await ipSeenBy(1, '203.0.113.7')).toBe('203.0.113.7');
  });

  it('cannot be fooled by a forged address added by the client itself', async () => {
    expect(await ipSeenBy(1, '1.1.1.1, 203.0.113.7')).toBe('203.0.113.7');
  });
});