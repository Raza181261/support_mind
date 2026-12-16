import { AppError } from "../../shared/errors/AppError";
import { isUniqueViolation } from "../../shared/utils/dbErrors";
import * as authRepo from "../auth/auth.repository";
import { startSession, type AuthResult } from "../auth/auth.service";
import {
  buildAuthorizationUrl,
  exchangeCode,
  isGoogleConfigured,
  verifyIdToken,
  type GoogleProfile,
} from "./google.client";
import { OAuthError, type OAuthErrorCode } from "./oauth.errors";
import * as repo from "./oauth.repository";
import {
  consumeState,
  saveState,
  type Intent,
  type OAuthState,
} from "./oauth.state";
import { randomToken } from "./pkce";

export type StartInput = {
  intent: Intent;
  companyName?: string;
  userId?: string;
};

// Step 1: remember what we need, and build the address to send the person to
export async function startGoogle(
  input: StartInput,
): Promise<{ url: string; state: string }> {
  if (!isGoogleConfigured())
    throw new AppError(404, "Google login is not set up.");

  const state = randomToken(24);
  const nonce = randomToken(24);
  const verifier = randomToken(32); // 43 characters, as PKCE requires
  try {
    await saveState(state, {
      intent: input.intent,
      verifier,
      nonce,
      companyName: input.companyName,
      userId: input.userId,
    });
  } catch (error) {
    console.error(
      "[oauth] could not save the login state:",
      (error as Error).message,
    );
    throw new AppError(503, "Google login is temporarily unavailable.");
  }
  return { url: buildAuthorizationUrl({ state, nonce, verifier }), state };
}

export type Completion =
  | { ok: true; kind: "session"; session: AuthResult }
  | { ok: true; kind: "linked" }
  | { ok: false; intent: Intent | null; code: OAuthErrorCode };

// Step 2 (the controller already checked the browser's cookie): finish the sign-in.
// Expected problems come back as { ok: false, code }, so the person always lands on a page with a reason.
export async function completeGoogle(input: {
  state: string;
  code?: string;
  googleError?: string;
}): Promise<Completion> {
  const entry = await consumeState(input.state).catch(() => null);
  if (!entry) return { ok: false, intent: null, code: "invalid_state" };

  const fail = (code: OAuthErrorCode): Completion => ({
    ok: false,
    intent: entry.intent,
    code,
  });
  if (input.googleError || !input.code) return fail("access_denied");

  try {
    const idToken = await exchangeCode(input.code, entry.verifier);
    const profile = await verifyIdToken(idToken, entry.nonce);
    if (!profile.emailVerified) return fail("email_not_verified");
    return await resolve(entry, profile);
  } catch (error) {
    if (error instanceof OAuthError) return fail(error.code);
    throw error;
  }
}

async function resolve(
  entry: OAuthState,
  profile: GoogleProfile,
): Promise<Completion> {
  const fail = (code: OAuthErrorCode): Completion => ({
    ok: false,
    intent: entry.intent,
    code,
  });
  const linkedUser = await repo.findUserByGoogleSub(profile.sub);

  // Connecting Google to the account of someone who is already logged in
  if (entry.intent === "link") {
    if (!entry.userId) return fail("invalid_state");
    if (linkedUser)
      return linkedUser.id === entry.userId
        ? { ok: true, kind: "linked" }
        : fail("already_linked");
    if (await repo.googleSubOf(entry.userId)) return fail("already_linked"); // they already connected a different Google account
    try {
      await repo.linkGoogle(entry.userId, profile.sub);
    } catch (error) {
      if (isUniqueViolation(error)) return fail("already_linked");
      throw error;
    }
    return { ok: true, kind: "linked" };
  }

  // This Google account is already connected: just sign in
  if (linkedUser)
    return {
      ok: true,
      kind: "session",
      session: await startSession(linkedUser),
    };

  if (entry.intent === "login") return fail("not_linked");

  // A new company. We never attach Google to an existing email: see the design notes.
  if (await authRepo.findUserByEmail(profile.email))
    return fail("email_in_use");
  try {
    const user = await repo.createTenantWithGoogleAdmin({
      companyName:
        entry.companyName ?? `${profile.name ?? profile.email}'s company`,
      email: profile.email,
      name: profile.name,
      sub: profile.sub,
    });
    return { ok: true, kind: "session", session: await startSession(user) };
  } catch (error) {
    if (isUniqueViolation(error)) return fail("email_in_use");
    throw error;
  }
}

export async function getAccount(userId: string) {
  const row = await repo.loadAccount(userId);
  if (!row) throw new AppError(404, "Account not found");
  return {
    email: row.email,
    role: row.role,
    hasPassword: row.has_password,
    google: { linked: row.google_linked },
  };
}

export async function disconnectGoogle(userId: string): Promise<void> {
  const account = await repo.loadAccount(userId);
  if (!account || !account.google_linked)
    throw new AppError(404, "Google is not connected.");
  if (!account.has_password) {
    throw new AppError(
      409,
      "This account has no password, so Google is the only way to sign in. It cannot be disconnected.",
    );
  }
  await repo.unlinkGoogle(userId);
}
