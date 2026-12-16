import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { pool } from '../../config/db';
import { truncateAllTables, closeDb } from '../../../tests/helpers/db';
import { bearer, createAgent, createCompany } from '../../../tests/helpers/factories';
import { DEFAULT_AI_SETTINGS } from '../ai/ai.settings';

const VALID = { enabled: false, minConfidence: 0.7, minMatchScore: 0.4, maxPassages: 3 };
const get = (token: string) => request(app).get('/api/ai/settings').set(bearer(token));
const put = (token: string, body: object) => request(app).put('/api/ai/settings').set(bearer(token)).send(body);

beforeEach(truncateAllTables);
afterAll(closeDb);

describe('AI settings API (integration)', () => {
  it('returns the defaults for a company that never saved anything', async () => {
    const acme = await createCompany('Acme', 'admin@acme.com');

    const res = await get(acme.adminToken);

    expect(res.status).toBe(200);
    expect(res.body.settings).toEqual(DEFAULT_AI_SETTINGS);
  });

  it('saves the settings, keeps other stored settings, and the AI code reads them', async () => {
    const acme = await createCompany('Acme', 'admin@acme.com');
    await pool.query(`UPDATE tenants SET settings = '{"theme":"dark"}' WHERE id = $1`, [acme.tenantId]);

    const saved = await put(acme.adminToken, VALID);

    expect(saved.status).toBe(200);
    expect(saved.body.settings).toEqual(VALID);
    expect((await get(acme.adminToken)).body.settings).toEqual(VALID);
    const row = await pool.query('SELECT settings FROM tenants WHERE id = $1', [acme.tenantId]);
    expect(row.rows[0].settings).toEqual({ theme: 'dark', ai: VALID });
  });

  it('rejects values that are out of range, missing or of the wrong type', async () => {
    const acme = await createCompany('Acme', 'admin@acme.com');

    for (const body of [{ ...VALID, minMatchScore: 1.5 }, { ...VALID, maxPassages: 20 }, { ...VALID, maxPassages: 2.5 },
      { ...VALID, enabled: 'yes' }, { enabled: true }, {}]) {
      expect((await put(acme.adminToken, body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  it('is for admins only, and never touches another company', async () => {
    const acme = await createCompany('Acme', 'admin@acme.com');
    const agent = await createAgent(acme.adminToken, 'agent@acme.com');
    const globex = await createCompany('Globex', 'admin@globex.com');

    expect((await get(agent.token)).status).toBe(403);
    expect((await put(agent.token, VALID)).status).toBe(403);
    await put(acme.adminToken, VALID);

    expect((await get(globex.adminToken)).body.settings).toEqual(DEFAULT_AI_SETTINGS);
  });
});