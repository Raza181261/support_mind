import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { closeDb } from '../../../tests/helpers/db';

afterAll(closeDb);

describe('GET /api/health (integration)', () => {
  it('returns 200 with database connected', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });
});