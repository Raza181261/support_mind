import { z } from 'zod';

export const listTicketsQuery = z.object({
  status: z.enum(['active', 'done']).optional(), // active = open, assigned, in progress. done = resolved, closed
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const updateTicketSchema = z
  .object({
    status: z.enum(['open', 'assigned', 'in_progress', 'resolved', 'closed']).optional(),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  })
  .refine((value) => value.status !== undefined || value.priority !== undefined, {
    message: 'Provide a status or a priority',
  });