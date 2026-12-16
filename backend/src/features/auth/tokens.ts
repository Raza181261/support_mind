import jwt from "jsonwebtoken";
import { createHash, randomBytes } from "crypto";
import { env } from "../../config/env";
import type { AccessTokenPayload, Role } from "./auth.types";

// export function signAccessToken(payload: AccessTokenPayload): string {
//   return jwt.sign(payload, env.jwtAccessSecret, {
//     algorithm: "HS256",
//     expiresIn: env.accessTokenTtlSeconds,
//   });
// }



export function signAccessToken(
  payload: AccessTokenPayload,
  ttlSeconds: number = env.accessTokenTtlSeconds
): string {
  return jwt.sign(payload, env.jwtAccessSecret, {
    algorithm: 'HS256',
    expiresIn: ttlSeconds,
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.jwtAccessSecret, {
    algorithms: ["HS256"],
  });
  if (typeof decoded === "string") {
    throw new Error("Invalid token payload");
  }
  return {
    sub: decoded.sub as string,
    tenantId: (decoded.tenantId as string | null) ?? null,
    role: decoded.role as Role,
  };
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateRefreshToken() {
  const token = randomBytes(48).toString("hex");
  return {
    token,
    tokenHash: hashRefreshToken(token),
    expiresAt: new Date(
      Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
    ),
  };
}
