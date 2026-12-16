import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiFetch, refreshSession } from "@/lib/api";
import { setAccessToken } from "@/lib/tokenStore";
import type { AuthResponse, User } from "@/lib/types";

export type AuthState = {
  status: "loading" | "authenticated" | "unauthenticated";
  user: User | null;
};

const initialState: AuthState = { status: "loading", user: null };

// On every page load: the refresh cookie (if any) gives us a new access token
export const restoreSession = createAsyncThunk("auth/restore", async () => {
  const { user } = await refreshSession();
  return user;
});

export const login = createAsyncThunk(
  "auth/login",
  async (input: { email: string; password: string }) => {
    const result = await apiFetch<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: input,
      auth: false,
    });
    setAccessToken(result.accessToken);
    return result.user;
  },
);

export const registerCompany = createAsyncThunk(
  "auth/register",
  async (input: { companyName: string; email: string; password: string }) => {
    const result = await apiFetch<AuthResponse>("/api/auth/register-tenant", {
      method: "POST",
      body: input,
      auth: false,
    });
    setAccessToken(result.accessToken);
    return result.user;
  },
);

export const logout = createAsyncThunk("auth/logout", async () => {
  try {
    await apiFetch("/api/auth/logout", { method: "POST", auth: false });
  } finally {
    setAccessToken(null);
  }
});

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    sessionEnded(state) {
      state.status = "unauthenticated";
      state.user = null;
    },
  },
  extraReducers: (builder) => {
    const signedIn = (state: AuthState, action: { payload: User }) => {
      state.status = "authenticated";
      state.user = action.payload;
    };
    const signedOut = (state: AuthState) => {
      state.status = "unauthenticated";
      state.user = null;
    };

    builder
      .addCase(restoreSession.fulfilled, signedIn)
      .addCase(restoreSession.rejected, signedOut)
      .addCase(login.fulfilled, signedIn)
      .addCase(registerCompany.fulfilled, signedIn)
      .addCase(logout.fulfilled, signedOut)
      .addCase(logout.rejected, signedOut);
  },
});

export const { sessionEnded } = authSlice.actions;
export default authSlice.reducer;
