import { z } from "zod";

export const sendMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(4000, "Message is too long"),
});

const limit = z.coerce.number().int().min(1).max(100).default(50);

export const listConversationsQuery = z.object({
  status: z.enum(["open", "escalated", "closed"]).optional(),
  limit,
});

export const listMessagesQuery = z.object({ limit });
