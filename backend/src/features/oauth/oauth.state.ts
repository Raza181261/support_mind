import { redis } from '../../config/redis';

export type Intent = 'login' | 'register' | 'link';

// Everything we need to remember between "send the person to Google" and "Google sends them back"
export type OAuthState = {
  intent: Intent;
  verifier: string; // the PKCE secret: it never leaves our side until the code exchange
  nonce: string;
  companyName?: string; // for "register"
  userId?: string; // for "link": who is connecting Google
};

const TTL_SECONDS = 10 * 60;
const keyFor = (state: string) => `oauth:state:${state}`;

export async function saveState(state: string, data: OAuthState): Promise<void> {
  await redis.set(keyFor(state), JSON.stringify(data), 'EX', TTL_SECONDS);
}

// Reading deletes it, so a state can be used exactly once and cannot be replayed
export async function consumeState(state: string): Promise<OAuthState | null> {
  const raw = await redis.getdel(keyFor(state));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as OAuthState;
  } catch {
    return null;
  }
}