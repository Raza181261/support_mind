import { createHash, generateKeyPairSync, randomBytes } from 'crypto';
import http from 'http';
import type { AddressInfo } from 'net';
import jwt from 'jsonwebtoken';

export type FakeIdentity = { email: string; name?: string; emailVerified?: boolean; sub?: string };
// Ways to make the ID token wrong, to check that our code notices
export type Tamper = 'none' | 'nonce' | 'audience' | 'issuer' | 'expired';

type IssuedCode = {
  challenge: string;
  nonce: string;
  redirectUri: string;
  identity: Required<FakeIdentity>;
};

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function startFakeGoogle(options: { port?: number; clientId?: string; clientSecret?: string } = {}) {
  const clientId = options.clientId ?? 'test-client-id';
  const clientSecret = options.clientSecret ?? 'test-client-secret';
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'fake-key-1', alg: 'RS256', use: 'sig' };

  const codes = new Map<string, IssuedCode>();
  const state = { identity: null as FakeIdentity | null, deny: false, tamper: 'none' as Tamper };
  let origin = '';
  let tokenRequests = 0;

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://fake');
    const send = (status: number, body: unknown, type = 'application/json') => {
      res.writeHead(status, { 'Content-Type': type });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };

    if (url.pathname === '/healthz') return send(200, { ok: true });
    if (url.pathname === '/certs') return send(200, { keys: [jwk] });

    if (url.pathname === '/auth' || url.pathname === '/approve') {
      const q = url.searchParams;
      const redirectUri = q.get('redirect_uri') ?? '';
      if (
        q.get('client_id') !== clientId ||
        q.get('response_type') !== 'code' ||
        q.get('code_challenge_method') !== 'S256' ||
        !q.get('code_challenge') ||
        !redirectUri
      ) {
        return send(400, 'Bad authorization request', 'text/plain');
      }

      const back = (params: Record<string, string>) => {
        const target = new URL(redirectUri);
        for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
        res.writeHead(302, { Location: target.toString() });
        res.end();
      };
      const issue = (identity: FakeIdentity) => {
        const code = randomBytes(16).toString('hex');
        const email = identity.email.toLowerCase();
        codes.set(code, {
          challenge: q.get('code_challenge')!,
          nonce: q.get('nonce') ?? '',
          redirectUri,
          identity: {
            email,
            name: identity.name ?? email.split('@')[0],
            emailVerified: identity.emailVerified ?? true,
            sub: identity.sub ?? `fake-sub-${email}`,
          },
        });
        back({ code, state: q.get('state') ?? '' });
      };

      if (url.pathname === '/approve') {
        if (q.get('cancel')) return back({ error: 'access_denied', state: q.get('state') ?? '' });
        const email = (q.get('email') ?? '').trim();
        // An email that starts with "unverified" plays an account whose email Google has not verified
        return email ? issue({ email, emailVerified: !email.startsWith('unverified') }) : send(400, 'Missing email', 'text/plain');
      }

      // /auth: automatic answers for tests, or a sign-in page for the browser tests
      if (state.deny) return back({ error: 'access_denied', state: q.get('state') ?? '' });
      if (state.identity) return issue(state.identity);

      const hidden = [...q.entries()]
        .map(([key, value]) => `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`)
        .join('');
      return send(
        200,
        `<!doctype html><html><body><h1>Fake Google</h1><form action="/approve" method="get">${hidden}` +
          `<label>Email <input name="email" type="email"></label>` +
          `<button type="submit">Continue</button><button type="submit" name="cancel" value="1">Cancel</button>` +
          `</form></body></html>`,
        'text/html'
      );
    }

    if (url.pathname === '/token' && req.method === 'POST') {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        const form = new URLSearchParams(raw);
        if (form.get('grant_type') !== 'authorization_code') return send(400, { error: 'unsupported_grant_type' });
        if (form.get('client_id') !== clientId || form.get('client_secret') !== clientSecret) {
          return send(401, { error: 'invalid_client' });
        }

        const code = form.get('code') ?? '';
        const issued = codes.get(code);
        if (!issued) return send(400, { error: 'invalid_grant' });
        codes.delete(code); // a code works once

        const verifier = form.get('code_verifier') ?? '';
        const challenge = createHash('sha256').update(verifier).digest('base64url');
        if (form.get('redirect_uri') !== issued.redirectUri || challenge !== issued.challenge) {
          return send(400, { error: 'invalid_grant' }); // wrong redirect address, or the PKCE check failed
        }

        tokenRequests += 1;
        const now = Math.floor(Date.now() / 1000);
        const { identity } = issued;
        const idToken = jwt.sign(
          {
            iss: state.tamper === 'issuer' ? 'https://evil.example' : origin,
            aud: state.tamper === 'audience' ? 'someone-else' : clientId,
            sub: identity.sub,
            email: identity.email,
            email_verified: identity.emailVerified,
            name: identity.name,
            nonce: state.tamper === 'nonce' ? 'wrong-nonce' : issued.nonce,
            iat: now,
            exp: state.tamper === 'expired' ? now - 3600 : now + 3600,
          },
          privateKey,
          { algorithm: 'RS256', keyid: 'fake-key-1' }
        );
        send(200, {
          access_token: 'fake-access-token',
          expires_in: 3600,
          id_token: idToken,
          token_type: 'Bearer',
          scope: 'openid email profile',
        });
      });
      return;
    }

    send(404, { error: 'not_found' });
  });

  await new Promise<void>((resolve) => server.listen(options.port ?? 0, resolve));
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;

  return {
    origin,
    authUrl: `${origin}/auth`,
    tokenUrl: `${origin}/token`,
    jwksUrl: `${origin}/certs`,
    issuer: origin,
    clientId,
    clientSecret,
    // Automatic mode: every sign-in page visit is answered as this person. null switches it off.
    setIdentity: (identity: FakeIdentity | null) => {
      state.identity = identity;
    },
    setDeny: (deny: boolean) => {
      state.deny = deny;
    },
    setTamper: (tamper: Tamper) => {
      state.tamper = tamper;
    },
    get tokenRequests() {
      return tokenRequests;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}