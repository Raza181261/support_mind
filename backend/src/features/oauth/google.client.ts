import { createPublicKey, type KeyObject } from "crypto";
import jwt from "jsonwebtoken";
import { env } from "../../config/env";
import { OAuthError } from "./oauth.errors";
import { challengeFor } from "./pkce";

export const isGoogleConfigured = (): boolean =>
  Boolean(env.googleClientId && env.googleClientSecret);

// Node's "fetch failed" hides the real reason in error.cause (for example ETIMEDOUT or ENOTFOUND)
function describeNetworkError(error: unknown): string {
  const e = error as {
    name?: string;
    message?: string;
    cause?: { code?: string; message?: string };
  } | null;
  return [e?.name, e?.message, e?.cause?.code ?? e?.cause?.message]
    .filter(Boolean)
    .join(" / ");
}

export type GoogleProfile = {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
};

export function buildAuthorizationUrl(input: {
  state: string;
  nonce: string;
  verifier: string;
}): string {
  const url = new URL(env.googleAuthUrl);
  url.search = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: env.googleRedirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: input.state,
    nonce: input.nonce,
    code_challenge: challengeFor(input.verifier),
    code_challenge_method: "S256",
    prompt: "select_account", // always let the person choose the Google account
  }).toString();
  return url.toString();
}

// Trade the one-time code for tokens. We keep only the ID token (to learn WHO signed in).
// We never ask for, or store, access to anything inside the person's Google account.
export async function exchangeCode(
  code: string,
  verifier: string,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(env.googleTokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.googleClientId,
        client_secret: env.googleClientSecret,
        redirect_uri: env.googleRedirectUri,
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    // } catch {
    //   throw new OAuthError("unavailable");
    // }
  } catch (error) {
    console.error(
      "[oauth] could not reach the Google token address:",
      describeNetworkError(error),
    );
    throw new OAuthError("unavailable");
  }

  if (!response.ok) {
    console.error(
      `[oauth] Google refused the code exchange (HTTP ${response.status})`,
    ); // never log the code itself
    throw new OAuthError("exchange_failed");
  }

  const body = (await response.json().catch(() => null)) as {
    id_token?: unknown;
  } | null;
  if (typeof body?.id_token !== "string")
    throw new OAuthError("exchange_failed");
  return body.id_token;
}

// --- Google's public signing keys, cached ---
type KeyCache = { keys: Map<string, KeyObject>; fetchedAt: number };
let cache: KeyCache | null = null;
const KEY_TTL_MS = 60 * 60_000;
const REFETCH_MIN_MS = 60_000;

export function clearKeyCache(): void {
  cache = null;
}

async function refreshKeys(): Promise<KeyCache> {
  let response: Response;
  try {
    response = await fetch(env.googleJwksUrl, {
      signal: AbortSignal.timeout(30_000),
    });
    // } catch {
    //   throw new OAuthError("unavailable");
    // }
  } catch (error) {
    console.error(
      "[oauth] could not download Google's signing keys:",
      describeNetworkError(error),
    );
    throw new OAuthError("unavailable");
  }

  // if (!response.ok) throw new OAuthError("unavailable");

  if (!response.ok) {
    console.error(
      `[oauth] Google's key address answered HTTP ${response.status}`,
    );
    throw new OAuthError("unavailable");
  }

  const body = (await response.json().catch(() => null)) as {
    keys?: Array<Record<string, unknown>>;
  } | null;
  const keys = new Map<string, KeyObject>();
  for (const jwk of body?.keys ?? []) {
    if (typeof jwk.kid === "string" && jwk.kty === "RSA") {
      keys.set(jwk.kid, createPublicKey({ key: jwk as never, format: "jwk" }));
    }
  }
  cache = { keys, fetchedAt: Date.now() };
  return cache;
}

async function keyFor(kid: string): Promise<KeyObject> {
  let current =
    cache && Date.now() - cache.fetchedAt < KEY_TTL_MS
      ? cache
      : await refreshKeys();
  let key = current.keys.get(kid);
  // Google rotates its keys, so an unknown key id may just be a new one. Look again, at most once a minute.
  if (!key && Date.now() - current.fetchedAt > REFETCH_MIN_MS) {
    current = await refreshKeys();
    key = current.keys.get(kid);
  }
  if (!key) throw new OAuthError("invalid_token");
  return key;
}

// Checks the signature (RS256 only), the issuer, the audience (our client id), the expiry and the nonce
export async function verifyIdToken(
  idToken: string,
  expectedNonce: string,
): Promise<GoogleProfile> {
  const decoded = jwt.decode(idToken, { complete: true });
  const kid = decoded?.header.kid;
  if (!kid) throw new OAuthError("invalid_token");

  const key = await keyFor(kid);
  let claims: jwt.JwtPayload;
  try {
    // const verified = jwt.verify(idToken, key, {
    //   algorithms: ["RS256"],
    //   issuer: env.googleIssuers,
    //   audience: env.googleClientId,
    //   clockTolerance: 30,
    // });

    const issuers = env.googleIssuers;

    if (issuers.length === 0) {
      throw new OAuthError("invalid_token");
    }

    const issuerList: [string, ...string[]] = [issuers[0], ...issuers.slice(1)];

    const verified = jwt.verify(idToken, key, {
      algorithms: ["RS256"],
      issuer: issuerList,
      audience: env.googleClientId,
      clockTolerance: 30,
    });

    if (typeof verified === "string") {
      throw new Error("unexpected payload");
    }

    claims = verified;

    if (typeof verified === "string") throw new Error("unexpected payload");
    claims = verified;
  } catch {
    throw new OAuthError("invalid_token");
  }

  if (claims.nonce !== expectedNonce) throw new OAuthError("invalid_token");
  if (typeof claims.sub !== "string" || typeof claims.email !== "string")
    throw new OAuthError("invalid_token");

  return {
    sub: claims.sub, // the stable identifier. An email address can change, `sub` never does.
    email: claims.email.toLowerCase(),
    emailVerified:
      claims.email_verified === true || claims.email_verified === "true",
    name: typeof claims.name === "string" ? claims.name.slice(0, 100) : null,
  };
}
