import { requireTenantId } from '../../shared/utils/tenant';
import { resolveAiSettings } from '../ai/ai.settings';
import type { AiSettings } from '../ai/ai.types';
import type { AccessTokenPayload } from '../auth/auth.types';
import * as repo from './aiSettings.repository';

export async function getAiSettings(auth: AccessTokenPayload): Promise<AiSettings> {
  return resolveAiSettings(await repo.readTenantSettings(requireTenantId(auth)));
}

export async function saveAiSettings(auth: AccessTokenPayload, input: AiSettings): Promise<AiSettings> {
  await repo.writeAiSettings(requireTenantId(auth), input);
  return resolveAiSettings({ ai: input });
}