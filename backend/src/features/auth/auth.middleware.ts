import { Request, Response, NextFunction } from "express";
import { AppError } from "../../shared/errors/AppError";
import { verifyAccessToken } from "./tokens";
import type { Role } from "./auth.types";

// Who are you? Reads "Authorization: Bearer <token>" and attaches req.auth.
export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return next(new AppError(401, "Authentication required"));
  }

  try {
    req.auth = verifyAccessToken(header.slice("Bearer ".length));
    next();
  } catch {
    next(new AppError(401, "Invalid or expired token"));
  }
}

// Are you allowed? Use after authenticate: authorize('admin', 'super_admin')
export function authorize(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new AppError(401, "Authentication required"));
    }
    if (!allowedRoles.includes(req.auth.role)) {
      return next(new AppError(403, "You do not have permission to do this"));
    }
    next();
  };
}
