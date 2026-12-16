import { env } from '../../src/config/env';
import { clearKeyCache } from '../../src/features/oauth/google.client';

type FakeGoogle = {
  clientId: string; clientSecret: string; authUrl: string; tokenUrl: string; jwksUrl: string; issuer: string;
};

// Points the app at the fake Google. Returns a function that puts everything back.
export function useFakeGoogle(
  fake: FakeGoogle,
  redirectUri = 'http://localhost:5000/api/auth/google/callback'
): () => void {
  const before = {
    clientId: env.googleClientId, clientSecret: env.googleClientSecret, authUrl: env.googleAuthUrl,
    tokenUrl: env.googleTokenUrl, jwksUrl: env.googleJwksUrl, issuers: env.googleIssuers,
    redirectUri: env.googleRedirectUri,
  };
  env.googleClientId = fake.clientId;
  env.googleClientSecret = fake.clientSecret;
  env.googleAuthUrl = fake.authUrl;
  env.googleTokenUrl = fake.tokenUrl;
  env.googleJwksUrl = fake.jwksUrl;
  env.googleIssuers = [fake.issuer];
  env.googleRedirectUri = redirectUri;
  clearKeyCache();

  return () => {
    env.googleClientId = before.clientId;
    env.googleClientSecret = before.clientSecret;
    env.googleAuthUrl = before.authUrl;
    env.googleTokenUrl = before.tokenUrl;
    env.googleJwksUrl = before.jwksUrl;
    env.googleIssuers = before.issuers;
    env.googleRedirectUri = before.redirectUri;
    clearKeyCache();
  };
}