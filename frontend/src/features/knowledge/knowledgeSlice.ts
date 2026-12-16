import { createAsyncThunk, createSlice, isAnyOf } from "@reduxjs/toolkit";
import { apiFetch } from "@/lib/api";
import type { KnowledgeSource } from "@/lib/types";
import { logout, sessionEnded } from "../auth/authSlice";

export type KnowledgeState = {
  items: KnowledgeSource[]; // newest first, as the server sends them
  loaded: boolean;
  error: string | null;
  // Goes up with every change we make. A list that was requested before the latest change
  // is out of date, and must not overwrite what we already know.
  version: number;
};

const initialState: KnowledgeState = {
  items: [],
  loaded: false,
  error: null,
  version: 0,
};

export const fetchSources = createAsyncThunk(
  "knowledge/fetch",
  async (_: void, { getState }) => {
    const version = (getState() as { knowledge: KnowledgeState }).knowledge
      .version;
    const { sources } = await apiFetch<{ sources: KnowledgeSource[] }>(
      "/api/knowledge/sources",
    );
    return { sources, version };
  },
);

export const uploadSource = createAsyncThunk(
  "knowledge/upload",
  async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const { source } = await apiFetch<{ source: KnowledgeSource }>(
      "/api/knowledge/sources",
      {
        method: "POST",
        body: form,
      },
    );
    return source;
  },
);

export const deleteSource = createAsyncThunk(
  "knowledge/delete",
  async (id: string) => {
    await apiFetch(`/api/knowledge/sources/${id}`, { method: "DELETE" });
    return id;
  },
);

export const reindexSource = createAsyncThunk(
  "knowledge/reindex",
  async (id: string) => {
    const { source } = await apiFetch<{ source: KnowledgeSource }>(
      `/api/knowledge/sources/${id}/reindex`,
      {
        method: "POST",
      },
    );
    return source;
  },
);

const slice = createSlice({
  name: "knowledge",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchSources.fulfilled, (state, action) => {
        if (action.payload.version !== state.version) return; // out of date
        state.items = action.payload.sources;
        state.loaded = true;
        state.error = null;
      })
      .addCase(fetchSources.rejected, (state, action) => {
        state.error = action.error.message ?? "Could not load the documents";
      })
      .addCase(uploadSource.fulfilled, (state, action) => {
        state.version += 1;
        state.loaded = true;
        state.items = [
          action.payload,
          ...state.items.filter((item) => item.id !== action.payload.id),
        ];
      })
      .addCase(deleteSource.fulfilled, (state, action) => {
        state.version += 1;
        state.items = state.items.filter((item) => item.id !== action.payload);
      })
      .addCase(reindexSource.fulfilled, (state, action) => {
        state.version += 1;
        state.items = state.items.map((item) =>
          item.id === action.payload.id ? action.payload : item,
        );
      })
      // Logging out (or losing the session) wipes everything, so the next user starts clean
      .addMatcher(
        isAnyOf(logout.fulfilled, logout.rejected, sessionEnded),
        () => initialState,
      );
  },
});

export default slice.reducer;
