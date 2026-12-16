import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { closeDb } from '../../../tests/helpers/db';

afterAll(closeDb);

describe('GET /api/health/live (integration)', () => {
  it('answers 200 for the container’s liveness check', async () => {
    const res = await request(app).get('/api/health/live');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});