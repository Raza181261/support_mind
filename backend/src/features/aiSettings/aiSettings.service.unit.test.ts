import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DEFAULT_AI_SETTINGS } from '../ai/ai.settings';
import type { AccessTokenPayload } from '../auth/auth.types';
import * as repo from './aiSettings.repository';
import { getAiSettings, saveAiSettings } from './aiSettings.service';

vi.mock('./aiSettings.repository');
const admin: AccessTokenPayload = { sub: 'admin-1', tenantId: 'tenant-1', role: 'admin' };

beforeEach(() => {
  vi.resetAllMocks();
});

describe('AI settings service (unit)', () => {
  it('fills in the defaults for a company that never saved anything', async () => {
    vi.mocked(repo.readTenantSettings).mockResolvedValue({});

    expect(await getAiSettings(admin)).toEqual(DEFAULT_AI_SETTINGS);
    expect(repo.readTenantSettings).toHaveBeenCalledWith('tenant-1');
  });

  it('saves for the admin’s company and returns what was saved', async () => {
    const input = { enabled: false, minConfidence: 0.7, minMatchScore: 0.4, maxPassages: 3 };

    expect(await saveAiSettings(admin, input)).toEqual(input);
    expect(repo.writeAiSettings).toHaveBeenCalledWith('tenant-1', input);
  });
});