import type { Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { verifyAccessToken } from "../features/auth/tokens";
import type { AccessTokenPayload } from "../features/auth/auth.types";

export type SocketData = { auth: AccessTokenPayload; expiresAt: number | null };

// Runs once per connection, before anything else. Same JWT as the REST API.
export function authenticateSocket(
  socket: Socket,
  next: (error?: Error) => void,
) {
  const token: unknown = socket.handshake.auth?.token;
  if (typeof token !== "string" || token.length === 0) {
    return next(new Error("Authentication required"));
  }

  try {
    const auth = verifyAccessToken(token);
    if (!auth.tenantId) {
      return next(new Error("This account is not linked to a company"));
    }

    const decoded = jwt.decode(token) as { exp?: number } | null;
    const data: SocketData = {
      auth,
      expiresAt: decoded?.exp ? decoded.exp * 1000 : null,
    };
    socket.data = data;
    next();
  } catch {
    next(new Error("Invalid or expired token"));
  }
}
