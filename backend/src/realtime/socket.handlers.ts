import type { Socket } from "socket.io";
import { z } from "zod";
import { AppError } from "../shared/errors/AppError";
import { isUuid } from "../shared/utils/uuid";
import { consumeRateLimit } from "../shared/utils/rateLimiter";
import { RULES } from "../shared/utils/rateLimitRules";
import { sendMessageSchema } from "../features/conversations/conversations.schemas";
import {
  getConversation,
  sendMessage,
} from "../features/conversations/conversations.service";
import { conversationRoom, staffRoom } from "./rooms";
import type { SocketData } from "./socket.auth";

type Ack = (response: { ok: boolean; data?: unknown; error?: string }) => void;

const conversationIdSchema = z
  .string()
  .refine(isUuid, "Invalid conversation id");
const joinSchema = z.object({ conversationId: conversationIdSchema });
const sendSchema = z.object({
  conversationId: conversationIdSchema,
  content: sendMessageSchema.shape.content,
});
const typingSchema = z.object({
  conversationId: conversationIdSchema,
  isTyping: z.boolean(),
});

function parse<S extends z.ZodType>(schema: S, payload: unknown): z.infer<S> {
  const result = schema.safeParse(payload);
  if (!result.success) {
    throw new AppError(
      400,
      result.error.issues[0]?.message ?? "Invalid request",
    );
  }
  return result.data;
}

// Wraps a handler so it always answers the client with { ok, data } or { ok, error }
function safe(handler: (payload: unknown) => Promise<unknown>) {
  return async (payload: unknown, ack?: unknown) => {
    const respond: Ack =
      typeof ack === "function" ? (ack as Ack) : () => undefined;
    try {
      const data = await handler(payload);
      respond({ ok: true, data });
    } catch (error) {
      if (error instanceof AppError) {
        respond({ ok: false, error: error.message });
      } else {
        console.error("[socket] handler failed:", error);
        respond({ ok: false, error: "Something went wrong" });
      }
    }
  };
}

export function registerSocketHandlers(socket: Socket) {
  const { auth, expiresAt } = socket.data as SocketData;
  const tenantId = auth.tenantId as string;

  // Staff automatically listen to their whole company
  if (auth.role === "agent" || auth.role === "admin") {
    void socket.join(staffRoom(tenantId));
  }

  // A connection must not outlive its token
  if (expiresAt) {
    const timer = setTimeout(
      () => {
        socket.emit("auth:expired");
        socket.disconnect();
      },
      Math.max(0, expiresAt - Date.now()),
    );
    socket.on("disconnect", () => clearTimeout(timer));
  }

  socket.on(
    "conversation:join",
    safe(async (payload) => {
      const { conversationId } = parse(joinSchema, payload);
      // Same access rule as REST: wrong company or someone else's chat means "not found"
      await getConversation(auth, conversationId);
      await socket.join(conversationRoom(conversationId));
    }),
  );

  socket.on(
    "conversation:leave",
    safe(async (payload) => {
      const { conversationId } = parse(joinSchema, payload);
      await socket.leave(conversationRoom(conversationId));
    }),
  );

  socket.on(
    "message:send",
    safe(async (payload) => {
      const { conversationId, content } = parse(sendSchema, payload);

      const limit = await consumeRateLimit(RULES.message, auth.sub);
      if (!limit.allowed) {
        throw new AppError(429, "You are sending messages too fast");
      }

      // Saving + announcing happens inside the service; the broadcast code does the rest
      const message = await sendMessage(auth, conversationId, content);
      return { message };
    }),
  );

  socket.on("typing", (payload: unknown) => {
    const result = typingSchema.safeParse(payload);
    if (!result.success) return;

    const room = conversationRoom(result.data.conversationId);
    // Only sockets that were allowed to join this conversation are in its room
    if (!socket.rooms.has(room)) return;

    socket.to(room).emit("typing", {
      conversationId: result.data.conversationId,
      userId: auth.sub,
      role: auth.role,
      isTyping: result.data.isTyping,
    });
  });
}
