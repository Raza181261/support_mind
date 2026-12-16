import { z } from 'zod';

export const searchSchema = z.object({
  query: z.string().trim().min(1, 'Query is required').max(500, 'Query is too long'),
  limit: z.number().int().min(1).max(10).default(5),
});