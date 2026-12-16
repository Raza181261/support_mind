import { z } from 'zod';

export const aiSettingsSchema = z.object({
  enabled: z.boolean(),
  minConfidence: z.number().min(0).max(1),
  minMatchScore: z.number().min(0).max(1),
  maxPassages: z.number().int().min(1).max(8),
});