import { pool } from '../../config/db';
import type { AiSettings } from '../ai/ai.types';

export async function readTenantSettings(tenantId: string): Promise<unknown> {
  const result = await pool.query<{ settings: unknown }>('SELECT settings FROM tenants WHERE id = $1', [tenantId]);
  return result.rows[0]?.settings ?? {};
}

// Replaces only the "ai" key, so anything else stored in tenants.settings stays as it is
export async function writeAiSettings(tenantId: string, settings: AiSettings): Promise<void> {
  await pool.query(`UPDATE tenants SET settings = jsonb_set(settings, '{ai}', $2::jsonb, true) WHERE id = $1`, [
    tenantId,
    JSON.stringify(settings),
  ]);
}