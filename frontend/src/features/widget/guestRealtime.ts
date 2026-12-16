import type { Conversation, Message } from "@/lib/types";
import type { AppDispatch } from "@/store/store";
import {
  ASSISTANT_TIMEOUT_MS,
  createTypingTracker,
  isAuthError,
  type SocketLike,
} from "../realtime/shared";
import {
  assistantWorkingChanged,
  catchUpGuest,
  conversationUpdated,
  messageReceived,
  typingChanged,
} from "./widgetSlice";

export function registerGuestRealtime(
  socket: SocketLike,
  dispatch: AppDispatch,
  getConversationId: () => string | null,
  onExpired: () => void,
): () => void {
  const typing = createTypingTracker((_key, isTyping) =>
    dispatch(typingChanged(isTyping)),
  );
  const assistant = createTypingTracker(
    (_key, working) => dispatch(assistantWorkingChanged(working)),
    ASSISTANT_TIMEOUT_MS,
  );

  const handlers: Record<string, (...args: any[]) => void> = {
    // On every (re)connect: rejoin the room and catch up on anything missed
    connect: () => {
      const conversationId = getConversationId();
      if (conversationId) void dispatch(catchUpGuest(conversationId));
    },
    "message:new": (message: Message) => dispatch(messageReceived(message)),
    "conversation:updated": (conversation: Conversation) =>
      dispatch(
        conversationUpdated({
          id: conversation.id,
          status: conversation.status,
        }),
      ),
    typing: (payload: { conversationId: string; isTyping: boolean }) =>
      typing.update(payload.conversationId, payload.isTyping),
    "assistant:working": (payload: {
      conversationId: string;
      working: boolean;
    }) => {
      assistant.update(payload.conversationId, payload.working);
      if (
        !payload.working &&
        payload.conversationId === getConversationId()
      ) {
        void dispatch(catchUpGuest(payload.conversationId));
      }
    },
    // Guests have no refresh token: when the 24h token ends, the chat starts fresh
    "auth:expired": () => onExpired(),
    connect_error: (error: Error) => {
      if (isAuthError(error)) onExpired();
    },
  };

  for (const [event, handler] of Object.entries(handlers))
    socket.on(event, handler);

  return () => {
    for (const [event, handler] of Object.entries(handlers))
      socket.off(event, handler);
    typing.clear();
    assistant.clear();
  };
}
