import { generateKeyPairSync, type KeyObject } from "crypto";
import jwt from "jsonwebtoken";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { env } from "../../config/env";
import {
  buildAuthorizationUrl,
  clearKeyCache,
  exchangeCode,
  verifyIdToken,
} from "./google.client";
import { challengeFor } from "./pkce";

const ISSUER = "https://accounts.google.com";
const pair = () => generateKeyPairSync("rsa", { modulusLength: 2048 });
const main = pair();
const jwkOf = (publicKey: KeyObject, kid: string) => ({
  ...publicKey.export({ format: "jwk" }),
  kid,
  alg: "RS256",
  use: "sig",
});
const b64 = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

const claims = (overrides: Record<string, unknown> = {}) => ({
  iss: ISSUER,
  aud: "client-1",
  sub: "sub-1",
  email: "Ann@Example.com",
  email_verified: true,
  name: "Ann",
  nonce: "nonce-1",
  ...overrides,
});
const sign = (
  payload = claims(),
  options: jwt.SignOptions = {},
  key: KeyObject = main.privateKey,
  kid = "k1",
) =>
  jwt.sign(payload, key, {
    algorithm: "RS256",
    keyid: kid,
    expiresIn: "1h",
    ...options,
  });

function stubJwks(keys: object[]) {
  const fetchMock = vi.fn(
    async () =>
      ({
        ok: true,
        status: 200,
        json: async () => ({ keys }),
      }) as unknown as Response,
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  env.googleClientId = "client-1";
  env.googleClientSecret = "secret-1";
  env.googleRedirectUri = "http://localhost:5000/api/auth/google/callback";
  env.googleIssuers = [ISSUER, "accounts.google.com"];
  env.googleAuthUrl = "https://accounts.google.test/auth";
  env.googleTokenUrl = "https://oauth.google.test/token";
  env.googleJwksUrl = "https://keys.google.test/certs";
  clearKeyCache();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.resetModules();
});

describe("buildAuthorizationUrl (unit)", () => {
  it("asks for a code with PKCE, a state, a nonce and the profile scopes", () => {
    const url = new URL(
      buildAuthorizationUrl({
        state: "s1",
        nonce: "n1",
        verifier: "my-verifier",
      }),
    );

    expect(`${url.origin}${url.pathname}`).toBe(
      "https://accounts.google.test/auth",
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "client-1",
      redirect_uri: "http://localhost:5000/api/auth/google/callback",
      response_type: "code",
      scope: "openid email profile",
      state: "s1",
      nonce: "n1",
      code_challenge: challengeFor("my-verifier"),
      code_challenge_method: "S256",
      prompt: "select_account",
    });
    expect(url.toString()).not.toContain("my-verifier");
  });
});

describe("exchangeCode (unit)", () => {
  it("sends the code, the PKCE verifier and our client credentials, and returns the ID token", async () => {
    const fetchMock = vi.fn(
      async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({ id_token: "the-token" }),
        }) as unknown as Response,
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(await exchangeCode("code-1", "verifier-1")).toBe("the-token");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://oauth.google.test/token");
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
      code: "code-1",
      client_id: "client-1",
      client_secret: "secret-1",
      redirect_uri: "http://localhost:5000/api/auth/google/callback",
      grant_type: "authorization_code",
      code_verifier: "verifier-1",
    });
  });

  it("turns every kind of failure into a short code", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const answer = (ok: boolean, body: unknown) =>
      vi.stubGlobal(
        "fetch",
        vi.fn(
          async () =>
            ({
              ok,
              status: ok ? 200 : 400,
              json: async () => body,
            }) as unknown as Response,
        ),
      );

    answer(false, { error: "invalid_grant" });
    await expect(exchangeCode("c", "v")).rejects.toMatchObject({
      code: "exchange_failed",
    });
    answer(true, {});
    await expect(exchangeCode("c", "v")).rejects.toMatchObject({
      code: "exchange_failed",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    await expect(exchangeCode("c", "v")).rejects.toMatchObject({
      code: "unavailable",
    });
  });
});

describe("verifyIdToken (unit)", () => {
  it("returns who signed in: the stable id, a lowercase email and the name", async () => {
    stubJwks([jwkOf(main.publicKey, "k1")]);

    expect(await verifyIdToken(sign(), "nonce-1")).toEqual({
      sub: "sub-1",
      email: "ann@example.com",
      emailVerified: true,
      name: "Ann",
    });
    // Google also uses the older issuer name
    expect(
      (
        await verifyIdToken(
          sign(claims({ iss: "accounts.google.com" })),
          "nonce-1",
        )
      ).sub,
    ).toBe("sub-1");
  });

  it("rejects every kind of bad token", async () => {
    stubJwks([jwkOf(main.publicKey, "k1")]);
    const other = pair();
    const cases: Array<[string, string]> = [
      ["wrong audience", sign(claims({ aud: "someone-else" }))],
      ["wrong issuer", sign(claims({ iss: "https://evil.example" }))],
      ["expired", sign(claims(), { expiresIn: -60 })],
      ["wrong nonce", sign(claims({ nonce: "another" }))],
      ["signed with another key", sign(claims(), {}, other.privateKey)],
      [
        "no signature at all",
        [b64({ alg: "none", typ: "JWT", kid: "k1" }), b64(claims()), ""].join(
          ".",
        ),
      ],
      [
        "HS256 signed with the public key",
        jwt.sign(
          claims(),
          main.publicKey.export({ type: "spki", format: "pem" }) as string,
          { algorithm: "HS256", keyid: "k1", expiresIn: "1h" },
        ),
      ],
      [
        "no key id",
        jwt.sign(claims(), main.privateKey, {
          algorithm: "RS256",
          expiresIn: "1h",
        }),
      ],
      ["no email", sign(claims({ email: undefined }))],
    ];

    for (const [name, token] of cases) {
      await expect(verifyIdToken(token, "nonce-1"), name).rejects.toMatchObject(
        { code: "invalid_token" },
      );
    }
  });

  it("rejects a key id Google does not publish, after looking once", async () => {
    const fetchMock = stubJwks([jwkOf(main.publicKey, "k1")]);

    await expect(
      verifyIdToken(sign(claims(), {}, pair().privateKey, "k9"), "nonce-1"),
    ).rejects.toMatchObject({ code: "invalid_token" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps Google’s keys for a while, and looks again when Google rotates them", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T10:00:00.000Z"));
    const fetchMock = stubJwks([jwkOf(main.publicKey, "k1")]);

    await verifyIdToken(sign(), "nonce-1");
    await verifyIdToken(sign(), "nonce-1");
    expect(fetchMock).toHaveBeenCalledTimes(1); // the second check used the saved keys

    const next = pair(); // Google starts using a new key
    fetchMock.mockImplementation(
      async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({
            keys: [jwkOf(main.publicKey, "k1"), jwkOf(next.publicKey, "k2")],
          }),
        }) as unknown as Response,
    );
    const rotated = sign(claims(), {}, next.privateKey, "k2");
    await expect(verifyIdToken(rotated, "nonce-1")).rejects.toMatchObject({
      code: "invalid_token",
    }); // too soon to look again

    vi.setSystemTime(Date.now() + 61_000);
    expect((await verifyIdToken(rotated, "nonce-1")).sub).toBe("sub-1");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports whether Google says the email is verified", async () => {
    stubJwks([jwkOf(main.publicKey, "k1")]);

    expect(
      (await verifyIdToken(sign(claims({ email_verified: false })), "nonce-1"))
        .emailVerified,
    ).toBe(false);
    expect(
      (await verifyIdToken(sign(claims({ email_verified: "true" })), "nonce-1"))
        .emailVerified,
    ).toBe(true);
  });

  it("is unavailable when Google’s keys cannot be loaded", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );

    await expect(verifyIdToken(sign(), "nonce-1")).rejects.toMatchObject({
      code: "unavailable",
    });
  });
});

describe("test endpoints (unit)", () => {
  it("refuses fake Google endpoints in production", async () => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GOOGLE_TOKEN_URL", "http://localhost:5002/token");

    await expect(import("../../config/env")).rejects.toThrow(/tests only/);
  });
});
