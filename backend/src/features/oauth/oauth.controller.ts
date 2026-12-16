import { Request, Response } from 'express';
import { env } from '../../config/env';
import { setRefreshCookie } from '../auth/auth.controller';
import { isGoogleConfigured } from './google.client';
import * as service from './oauth.service';
import type { Intent } from './oauth.state';

export const STATE_COOKIE = 'oauthState';
const COOKIE_PATH = '/api/auth/google';

const cookieOptions = {
  httpOnly: true,
  // secure: env.nodeEnv === 'production',
  secure: env.cookieSecure,
  // Lax, not Strict: Google sends the person back with an ordinary link click, and Strict cookies do not travel with it
  sameSite: 'lax' as const,
  path: COOKIE_PATH,
};

export async function providersController(_req: Request, res: Response) {
  res.json({ google: isGoogleConfigured() });
}

async function start(res: Response, input: service.StartInput) {
  const { url, state } = await service.startGoogle(input);
  res.cookie(STATE_COOKIE, state, { ...cookieOptions, maxAge: 10 * 60 * 1000 });
  res.json({ url });
}

// Browsers cannot send an Authorization header when they follow a link, so the frontend asks for the
// address with a normal request (login/register here, link below) and then navigates to it.
export async function startController(req: Request, res: Response) {
  await start(res, { intent: req.body.intent, companyName: req.body.companyName });
}

export async function linkStartController(req: Request, res: Response) {
  await start(res, { intent: 'link', userId: req.auth!.sub });
}

const toClient = (path: string) => `${env.clientUrl}${path}`;
const failurePath = (intent: Intent | null, code: string) =>
  intent === 'link'
    ? `/dashboard/account?error=${code}`
    : intent === 'register'
      ? `/register?error=${code}`
      : `/login?error=${code}`;

export async function callbackController(req: Request, res: Response) {
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const code = typeof req.query.code === 'string' ? req.query.code : undefined;
  const googleError = typeof req.query.error === 'string' ? req.query.error : undefined;

  res.clearCookie(STATE_COOKIE, { path: COOKIE_PATH }); // one try per state, whatever happens next

  // The state must come back in the SAME browser that started the login (stops "login CSRF")
  if (!state || req.cookies?.[STATE_COOKIE] !== state) {
    return res.redirect(toClient(failurePath(null, 'invalid_state')));
  }

  try {
    const outcome = await service.completeGoogle({ state, code, googleError });
    if (!outcome.ok) return res.redirect(toClient(failurePath(outcome.intent, outcome.code)));
    if (outcome.kind === 'linked') return res.redirect(toClient('/dashboard/account?google=linked'));

    setRefreshCookie(res, outcome.session); // the same session cookie as a password login
    return res.redirect(toClient('/dashboard'));
  } catch (error) {
    console.error('[oauth] unexpected error while finishing Google login:', error);
    return res.redirect(toClient(failurePath(null, 'unavailable')));
  }
}

export async function accountController(req: Request, res: Response) {
  res.json({ account: await service.getAccount(req.auth!.sub) });
}

export async function disconnectController(req: Request, res: Response) {
  await service.disconnectGoogle(req.auth!.sub);
  res.status(204).send();
}