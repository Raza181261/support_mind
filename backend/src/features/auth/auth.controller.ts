import { Request, Response } from "express";
import { env } from "../../config/env";
import * as authService from "./auth.service";
import type { AuthResult } from "./auth.service";

export const REFRESH_COOKIE = "refreshToken";
const COOKIE_PATH = "/api/auth";

// function sendAuthResponse(res: Response, status: number, result: AuthResult) {
//   res.cookie(REFRESH_COOKIE, result.refreshToken, {
//     httpOnly: true,
//     secure: env.nodeEnv === "production",
//     sameSite: "strict",
//     path: COOKIE_PATH,
//     expires: result.refreshExpiresAt,
//   });
//   res
//     .status(status)
//     .json({ user: result.user, accessToken: result.accessToken });
// }


export function setRefreshCookie(res: Response, result: AuthResult) {
  res.cookie(REFRESH_COOKIE, result.refreshToken, {
    httpOnly: true,
    // secure: env.nodeEnv === 'production',
    secure: env.cookieSecure,
    sameSite: 'strict',
    path: COOKIE_PATH,
    expires: result.refreshExpiresAt,
  });
}

function sendAuthResponse(res: Response, status: number, result: AuthResult) {
  setRefreshCookie(res, result);
  res.status(status).json({ user: result.user, accessToken: result.accessToken });
}

export async function registerTenantController(req: Request, res: Response) {
  const result = await authService.registerTenant(req.body);
  sendAuthResponse(res, 201, result);
}

export async function loginController(req: Request, res: Response) {
  const { email, password } = req.body;
  const result = await authService.login(email, password);
  sendAuthResponse(res, 200, result);
}

export async function refreshController(req: Request, res: Response) {
  const result = await authService.refresh(req.cookies?.[REFRESH_COOKIE]);
  sendAuthResponse(res, 200, result);
}

export async function logoutController(req: Request, res: Response) {
  await authService.logout(req.cookies?.[REFRESH_COOKIE]);
  res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
  res.status(204).send();
}

export async function meController(req: Request, res: Response) {
  // authenticate middleware guarantees req.auth exists here
  const user = await authService.getCurrentUser(req.auth!.sub);
  res.json({ user });
}


