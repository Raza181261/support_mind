import {
  createAsyncThunk,
  createSlice,
  isAnyOf,
  type PayloadAction,
} from "@reduxjs/toolkit";
import { apiFetch } from "@/lib/api";
import { joinConversation } from "@/lib/socket";
import type { Conversation, Message } from "@/lib/types";
import { logout, sessionEnded } from "../auth/authSlice";

export type ConversationsState = {
  items: Conversation[]; // newest first, as the server sends them
  selectedId: string | null;
  messages: Record<string, Message[]>; // history per conversation, loaded when opened
  unread: Record<string, number>;
  typing: Record<string, boolean>; // is the customer typing in this conversation?
  connected: boolean; // is the live connection up?
  loading: boolean;
  error: string | null;
};

const initialState: ConversationsState = {
  items: [],
  selectedId: null,
  messages: {},
  unread: {},
  typing: {},
  connected: false,
  loading: false,
  error: null,
};

export const fetchConversations = createAsyncThunk(
  "conversations/fetch",
  async () => {
    const { conversations } = await apiFetch<{ conversations: Conversation[] }>(
      "/api/conversations?limit=100",
    );
    return conversations;
  },
);

export const fetchMessages = createAsyncThunk(
  "conversations/fetchMessages",
  async (conversationId: string) => {
    const { messages } = await apiFetch<{ messages: Message[] }>(
      `/api/conversations/${conversationId}/messages?limit=100`,
    );
    return { conversationId, messages };
  },
);

// Open a conversation: join its room FIRST, then load history, so nothing is missed in between
export const selectConversation = createAsyncThunk(
  "conversations/select",
  async (conversationId: string, { dispatch }) => {
    dispatch(conversationSelected(conversationId));
    try {
      await joinConversation(conversationId);
    } catch {
      // live typing may not work, but the history still loads
    }
    await dispatch(fetchMessages(conversationId)).unwrap();
  },
);

export const sendMessage = createAsyncThunk(
  "conversations/sendMessage",
  async (input: { conversationId: string; content: string }) => {
    const { message } = await apiFetch<{ message: Message }>(
      `/api/conversations/${input.conversationId}/messages`,
      { method: "POST", body: { content: input.content } },
    );
    return message;
  },
);

export const assignToMe = createAsyncThunk(
  "conversations/assign",
  async (conversationId: string) => {
    const { conversation } = await apiFetch<{ conversation: Conversation }>(
      `/api/conversations/${conversationId}/assign`,
      { method: "POST" },
    );
    return conversation;
  },
);

export const closeConversation = createAsyncThunk(
  "conversations/close",
  async (conversationId: string) => {
    const { conversation } = await apiFetch<{ conversation: Conversation }>(
      `/api/conversations/${conversationId}/close`,
      { method: "POST" },
    );
    return conversation;
  },
);

function upsert(state: ConversationsState, conversation: Conversation) {
  const index = state.items.findIndex((c) => c.id === conversation.id);
  if (index === -1) state.items.unshift(conversation);
  else state.items[index] = { ...state.items[index], ...conversation };
}

function addToHistory(state: ConversationsState, message: Message) {
  const history = state.messages[message.conversationId];
  if (history && !history.some((m) => m.id === message.id))
    history.push(message);
}

const slice = createSlice({
  name: "conversations",
  initialState,
  reducers: {
    // Used for both "conversation:new" and "conversation:updated"
    conversationUpserted(state, action: PayloadAction<Conversation>) {
      upsert(state, action.payload);
    },
    messageReceived(state, action: PayloadAction<Message>) {
      const { id, conversationId, senderType } = action.payload;
      const history = state.messages[conversationId];

      if (history) {
        if (history.some((m) => m.id === id)) return; // already have it (sent by us, then broadcast)
        history.push(action.payload);
      }
      if (senderType === "customer" && state.selectedId !== conversationId) {
        state.unread[conversationId] = (state.unread[conversationId] ?? 0) + 1;
      }
    },
    conversationSelected(state, action: PayloadAction<string>) {
      state.selectedId = action.payload;
      delete state.unread[action.payload];
    },
    typingChanged(
      state,
      action: PayloadAction<{ conversationId: string; isTyping: boolean }>,
    ) {
      state.typing[action.payload.conversationId] = action.payload.isTyping;
    },
    connectionChanged(state, action: PayloadAction<boolean>) {
      state.connected = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchConversations.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchConversations.fulfilled, (state, action) => {
        state.loading = false;
        state.items = action.payload;
      })
      .addCase(fetchConversations.rejected, (state, action) => {
        state.loading = false;
        state.error = action.error.message ?? "Could not load conversations";
      })
      .addCase(fetchMessages.fulfilled, (state, action) => {
        state.messages[action.payload.conversationId] = action.payload.messages;
      })
      .addCase(sendMessage.fulfilled, (state, action) => {
        addToHistory(state, action.payload);
      })
      .addCase(assignToMe.fulfilled, (state, action) => {
        upsert(state, action.payload);
      })
      .addCase(closeConversation.fulfilled, (state, action) => {
        upsert(state, action.payload);
      })
      // Logging out (or losing the session) wipes everything, so the next user starts clean
      .addMatcher(
        isAnyOf(logout.fulfilled, logout.rejected, sessionEnded),
        () => initialState,
      );
  },
});

export const {
  conversationUpserted,
  messageReceived,
  conversationSelected,
  typingChanged,
  connectionChanged,
} = slice.actions;
export default slice.reducer;
