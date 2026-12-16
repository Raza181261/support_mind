import { refreshSession } from "@/lib/api";
import type { Conversation, Message, Ticket } from "@/lib/types";
import type { AppDispatch } from "@/store/store";
import { sessionEnded } from "../auth/authSlice";
import {
  connectionChanged,
  conversationUpserted,
  fetchConversations,
  messageReceived,
  selectConversation,
  typingChanged,
} from "../conversations/conversationsSlice";
import { createTypingTracker, isAuthError, type SocketLike } from "./shared";
import { ticketUpserted } from "../tickets/ticketsSlice";

const MAX_AUTH_RETRIES = 3;

// Connects live socket events to the Redux store. Returns a function that removes everything.
export function registerStaffRealtime(
  socket: SocketLike,
  dispatch: AppDispatch,
  getSelectedId: () => string | null,
): () => void {
  let firstConnect = true;
  let authRetries = 0;
  const typing = createTypingTracker((conversationId, isTyping) =>
    dispatch(typingChanged({ conversationId, isTyping })),
  );

  const handlers: Record<string, (...args: any[]) => void> = {
    connect: () => {
      authRetries = 0;
      dispatch(connectionChanged(true));
      // After a RECONNECT we may have missed events, so reload the list
      if (!firstConnect) void dispatch(fetchConversations());
      firstConnect = false;
      // Rooms are lost on disconnect: rejoin and reload the open conversation
      const selected = getSelectedId();
      if (selected) void dispatch(selectConversation(selected));
    },
    disconnect: (reason: string) => {
      dispatch(connectionChanged(false));
      // The server ended it (our token expired): reconnect, which sends the fresh token
      if (reason === "io server disconnect") socket.connect();
    },
    connect_error: (error: Error) => {
      if (!isAuthError(error) || authRetries >= MAX_AUTH_RETRIES) return;
      authRetries += 1;
      refreshSession()
        .then(() => socket.connect())
        .catch(() => dispatch(sessionEnded()));
    },
    "message:new": (message: Message) => dispatch(messageReceived(message)),
    "conversation:new": (conversation: Conversation) =>
      dispatch(conversationUpserted(conversation)),
    "conversation:updated": (conversation: Conversation) =>
      dispatch(conversationUpserted(conversation)),
    "ticket:new": (ticket: Ticket) => dispatch(ticketUpserted(ticket)),
    "ticket:updated": (ticket: Ticket) => dispatch(ticketUpserted(ticket)),
    typing: (payload: { conversationId: string; isTyping: boolean }) =>
      typing.update(payload.conversationId, payload.isTyping),
  };

  for (const [event, handler] of Object.entries(handlers))
    socket.on(event, handler);

  return () => {
    for (const [event, handler] of Object.entries(handlers))
      socket.off(event, handler);
    typing.clear();
  };
}
