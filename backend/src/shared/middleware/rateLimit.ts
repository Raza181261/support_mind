import { Request, Response, NextFunction } from "express";
import { AppError } from "../errors/AppError";
import { consumeRateLimit, type RateLimitRule } from "../utils/rateLimiter";

type KeyFn = (req: Request) => string;

export const byIp: KeyFn = (req) => req.ip ?? "unknown";

export const byIpAndEmail: KeyFn = (req) =>
  `${req.ip ?? "unknown"}:${String(req.body?.email ?? "").toLowerCase()}`;

export const byUser: KeyFn = (req) => req.auth?.sub ?? req.ip ?? "unknown";

export function rateLimit(rule: RateLimitRule, keyFn: KeyFn = byIp) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const result = await consumeRateLimit(rule, keyFn(req));

    if (!result.allowed) {
      res.setHeader("Retry-After", String(result.retryAfterSeconds));
      return next(
        new AppError(429, "Too many requests. Please try again later."),
      );
    }
    next();
  };
}
