import { z } from 'zod';
import type { AiSettings } from './ai.types';

// Starting values. Part 2 adds a settings page, and you should tune minMatchScore for your documents.
export const DEFAULT_AI_SETTINGS: AiSettings = {
  enabled: true,
  minConfidence: 0.6,
  minMatchScore: 0.25,
  maxPassages: 4,
};

const storedSchema = z.object({
  enabled: z.boolean().optional(),
  minConfidence: z.number().min(0).max(1).optional(),
  minMatchScore: z.number().min(0).max(1).optional(),
  maxPassages: z.number().int().min(1).max(8).optional(),
});

// tenants.settings looks like { "ai": { "minMatchScore": 0.3 } }.
// Anything missing or invalid falls back to the defaults.
export function resolveAiSettings(tenantSettings: unknown): AiSettings {
  const stored =
    typeof tenantSettings === 'object' && tenantSettings !== null
      ? (tenantSettings as { ai?: unknown }).ai
      : undefined;

  const parsed = storedSchema.safeParse(stored ?? {});
  return parsed.success ? { ...DEFAULT_AI_SETTINGS, ...parsed.data } : { ...DEFAULT_AI_SETTINGS };
}