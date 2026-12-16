import { AppError } from "../../shared/errors/AppError";
import * as repo from "./auth.repository";
import { hashPassword, verifyPassword, burnPasswordCheck } from "./password";
import {
  signAccessToken,
  generateRefreshToken,
  hashRefreshToken,
} from "./tokens";
import type { RegisterTenantInput } from "./auth.schemas";
import type { PublicUser, UserRecord } from "./auth.types";
import { isUniqueViolation } from '../../shared/utils/dbErrors';

export type AuthResult = {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
};

function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    tenantId: user.tenant_id,
    email: user.email,
    role: user.role,
  };
}

// function isUniqueViolation(error: unknown): boolean {
//   return (
//     typeof error === "object" &&
//     error !== null &&
//     (error as { code?: string }).code === "23505"
//   );
// }

async function issueTokens(user: UserRecord): Promise<AuthResult> {
  const accessToken = signAccessToken({
    sub: user.id,
    tenantId: user.tenant_id,
    role: user.role,
  });
  const refresh = generateRefreshToken();
  await repo.saveRefreshToken(user.id, refresh.tokenHash, refresh.expiresAt);
  return {
    user: toPublicUser(user),
    accessToken,
    refreshToken: refresh.token,
    refreshExpiresAt: refresh.expiresAt,
  };
}

export async function registerTenant(
  input: RegisterTenantInput,
): Promise<AuthResult> {
  const passwordHash = await hashPassword(input.password);

  let user: UserRecord;
  try {
    user = await repo.createTenantWithAdmin(
      input.companyName,
      input.email,
      passwordHash,
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError(409, "Email is already registered");
    }
    throw error;
  }

  return issueTokens(user);
}

export async function login(
  email: string,
  password: string,
): Promise<AuthResult> {
  const user = await repo.findUserByEmail(email);

  if (!user || !user.password_hash) {
    await burnPasswordCheck(password);
    throw new AppError(401, "Invalid email or password");
  }

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    throw new AppError(401, "Invalid email or password");
  }

  return issueTokens(user);
}

export async function refresh(
  rawToken: string | undefined,
): Promise<AuthResult> {
  if (!rawToken) {
    throw new AppError(401, "Refresh token missing");
  }

  const stored = await repo.findRefreshToken(hashRefreshToken(rawToken));
  if (!stored) {
    throw new AppError(401, "Invalid refresh token");
  }

  // A revoked token being used again means it may have been stolen:
  // kill every session of this user.
  if (stored.revoked_at) {
    await repo.revokeAllUserRefreshTokens(stored.user_id);
    throw new AppError(
      401,
      "Refresh token reuse detected. Please log in again.",
    );
  }

  if (stored.expires_at < new Date()) {
    throw new AppError(401, "Refresh token expired");
  }

  const revoked = await repo.revokeRefreshToken(stored.id);
  if (!revoked) {
    throw new AppError(401, "Invalid refresh token");
  }

  const user = await repo.findUserById(stored.user_id);
  if (!user) {
    throw new AppError(401, "Invalid refresh token");
  }

  return issueTokens(user);
}

export async function logout(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;

  const stored = await repo.findRefreshToken(hashRefreshToken(rawToken));
  if (stored && !stored.revoked_at) {
    await repo.revokeRefreshToken(stored.id);
  }
}

export async function getCurrentUser(userId: string): Promise<PublicUser> {
  const user = await repo.findUserById(userId);
  if (!user) {
    throw new AppError(404, "User not found");
  }
  return toPublicUser(user);
}



// Used by Google login: the same tokens as a password login
export async function startSession(user: UserRecord): Promise<AuthResult> {
  return issueTokens(user);
}