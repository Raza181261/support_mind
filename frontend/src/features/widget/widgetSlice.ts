import {
  createAsyncThunk,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";
import { ApiError, apiFetch } from "@/lib/api";
import {
  clearGuestToken,
  loadGuestToken,
  saveGuestToken,
} from "@/lib/guestSession";
import { joinConversation } from "@/lib/socket";
import { setAccessToken } from "@/lib/tokenStore";
import type {
  Conversation,
  ConversationStatus,
  Message,
  User,
} from "@/lib/types";

export type WidgetState = {
  status: "loading" | "ready"; // loading while we look for a saved chat
  hasSession: boolean; // do we have a guest identity yet?
  conversationId: string | null;
  closed: boolean; // did support close the conversation?
  messages: Message[];
  agentTyping: boolean;
  assistantWorking: boolean; // is the AI preparing a reply?
};

const initialState: WidgetState = {
  status: "loading",
  hasSession: false,
  conversationId: null,
  closed: false,
  messages: [],
  agentTyping: false,
  assistantWorking: false,
};

// A returning visitor: reuse the saved guest token and continue an open conversation
export const restoreGuest = createAsyncThunk(
  "widget/restore",
  async (widgetKey: string) => {
    const token = loadGuestToken(widgetKey);
    if (!token) return null;
    setAccessToken(token);

    try {
      const { conversations } = await apiFetch<{
        conversations: Conversation[];
      }>("/api/conversations?limit=1", { retryOn401: false });
      const latest = conversations[0];
      if (!latest || latest.status === "closed") {
        return { conversation: null, messages: [] as Message[] };
      }
      const { messages } = await apiFetch<{ messages: Message[] }>(
        `/api/conversations/${latest.id}/messages?limit=100`,
        { retryOn401: false },
      );
      return { conversation: latest, messages };
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearGuestToken(widgetKey); // the saved identity expired: start over
        setAccessToken(null);
        return null;
      }
      throw error;
    }
  },
);

// After a reconnect: rejoin the room, then reload messages and status
export const catchUpGuest = createAsyncThunk(
  "widget/catchUp",
  async (conversationId: string) => {
    try {
      await joinConversation(conversationId);
    } catch {
      // typing may not work, history still loads
    }
    const { messages } = await apiFetch<{ messages: Message[] }>(
      `/api/conversations/${conversationId}/messages?limit=100`,
      { retryOn401: false },
    );
    const { conversation } = await apiFetch<{ conversation: Conversation }>(
      `/api/conversations/${conversationId}`,
      { retryOn401: false },
    );
    return { conversationId, messages, status: conversation.status };
  },
);

// The first message creates everything that is still missing: guest identity, conversation
export const sendGuestMessage = createAsyncThunk(
  "widget/send",
  async (
    input: { widgetKey: string; content: string },
    { dispatch, getState },
  ) => {
    const { hasSession, closed, ...rest } = (
      getState() as { widget: WidgetState }
    ).widget;
    let conversationId = rest.conversationId;

    try {
      if (!hasSession) {
        const session = await apiFetch<{ user: User; accessToken: string }>(
          "/api/widget/session",
          {
            method: "POST",
            body: { widgetKey: input.widgetKey },
            auth: false,
          },
        );
        setAccessToken(session.accessToken);
        saveGuestToken(input.widgetKey, session.accessToken);
        dispatch(sessionStarted());
      }

      if (!conversationId || closed) {
        const { conversation } = await apiFetch<{ conversation: Conversation }>(
          "/api/conversations",
          {
            method: "POST",
            retryOn401: false,
          },
        );
        conversationId = conversation.id;
        dispatch(conversationStarted(conversation.id));
        try {
          await joinConversation(conversation.id);
        } catch {
          // the "connect" handler joins as soon as the socket is up
        }
      }

      const { message } = await apiFetch<{ message: Message }>(
        `/api/conversations/${conversationId}/messages`,
        { method: "POST", body: { content: input.content }, retryOn401: false },
      );
      return message;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearGuestToken(input.widgetKey);
        setAccessToken(null);
        dispatch(sessionExpired());
      }
      throw error;
    }
  },
);

function addMessage(state: WidgetState, message: Message) {
  if (message.conversationId !== state.conversationId) return;
  if (!state.messages.some((m) => m.id === message.id))
    state.messages.push(message);
}

const slice = createSlice({
  name: "widget",
  initialState,
  reducers: {
    sessionStarted(state) {
      state.hasSession = true;
      state.status = "ready";
    },
    // A brand-new conversation: forget the old one's messages
    conversationStarted(state, action: PayloadAction<string>) {
      state.conversationId = action.payload;
      state.closed = false;
      state.messages = [];
      state.agentTyping = false;
      state.assistantWorking = false;
    },
    messageReceived(state, action: PayloadAction<Message>) {
      addMessage(state, action.payload);
    },
    conversationUpdated(
      state,
      action: PayloadAction<{ id: string; status: ConversationStatus }>,
    ) {
      if (
        action.payload.id === state.conversationId &&
        action.payload.status === "closed"
      ) {
        state.closed = true;
      }
    },
    typingChanged(state, action: PayloadAction<boolean>) {
      state.agentTyping = action.payload;
    },
    assistantWorkingChanged(state, action: PayloadAction<boolean>) {
      state.assistantWorking = action.payload;
    },
    sessionExpired() {
      return { ...initialState, status: "ready" as const };
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(restoreGuest.fulfilled, (state, action) => {
        state.status = "ready";
        if (action.payload) {
          state.hasSession = true;
          state.conversationId = action.payload.conversation?.id ?? null;
          state.messages = action.payload.messages;
          state.closed = false;
        }
      })
      .addCase(restoreGuest.rejected, (state) => {
        state.status = "ready";
      })
      .addCase(sendGuestMessage.fulfilled, (state, action) => {
        addMessage(state, action.payload);
      })
      .addCase(catchUpGuest.fulfilled, (state, action) => {
        if (action.payload.conversationId !== state.conversationId) return;
        const messages = new Map(
          state.messages.map((message) => [message.id, message]),
        );
        for (const message of action.payload.messages)
          messages.set(message.id, message);
        state.messages = [...messages.values()].sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        );
        state.closed = action.payload.status === "closed";
      });
  },
});

// const sessionStartedAction = slice.actions.sessionStarted;
// const conversationStartedAction = slice.actions.conversationStarted;
export const {
  sessionStarted,
  conversationStarted,
  messageReceived,
  conversationUpdated,
  typingChanged,
  sessionExpired,
  assistantWorkingChanged,
} = slice.actions;
// void sessionStartedAction;
// void conversationStartedAction;
export default slice.reducer;
