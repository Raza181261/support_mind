import { z } from 'zod';

export const createSessionSchema = z.object({
  widgetKey: z.string().trim().min(1, 'Widget key is required').max(64),
  name: z.string().trim().max(100).optional(),
});

export type CreateSessionInput = z.infer<typeof createSessionSchema>;