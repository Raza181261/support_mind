import { defineConfig, devices } from "@playwright/test";

const FRONTEND = "http://localhost:3100";
const BACKEND = "http://localhost:5001";

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000, // the first page visit compiles it, which can take a while
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "npm run dev:e2e",
      cwd: "../backend",
      url: `${BACKEND}/api/health/ready`,
      reuseExistingServer: false, // never accidentally talk to a server that uses your dev data
      timeout: 60_000,
      

      // env: {
      //   CLIENT_URL: FRONTEND, // the backend only accepts requests from this origin
      //   EMBEDDING_PROVIDER: "fake", // no real embedding calls, no credits spent
      //   KAFKA_TOPIC_PREFIX: "e2e.", // never share topics or the consumer group with `npm run dev`
      //   KAFKA_CONSUMER_GROUP: "supportmind-e2e",
      // }, // the backend only accepts requests from this origin

      env: {
        CLIENT_URL: FRONTEND, // the backend only accepts requests from this origin
        EMBEDDING_PROVIDER: "fake", // no real embedding calls
        LLM_PROVIDER: "fake", // no real model calls, so no free quota is used
        AI_ENABLED: "true", // .env.test switches it off for the unit and integration tests
        AI_CONSUMER_GROUP: "supportmind-e2e-ai",
        KAFKA_TOPIC_PREFIX: "e2e.", // never share topics or consumer groups with `npm run dev`
        KAFKA_CONSUMER_GROUP: "supportmind-e2e",
        GOOGLE_CLIENT_ID: "test-client-id", // the fake Google below, never the real one
        GOOGLE_CLIENT_SECRET: "test-client-secret",
        GOOGLE_AUTH_URL: "http://localhost:5002/auth",
        GOOGLE_TOKEN_URL: "http://localhost:5002/token",
        GOOGLE_JWKS_URL: "http://localhost:5002/certs",
        GOOGLE_ISSUER: "http://localhost:5002",
        GOOGLE_REDIRECT_URI: "http://localhost:5001/api/auth/google/callback",
      },
    },
        {
      command: 'npm run fake:google',
      cwd: '../backend',
      url: 'http://localhost:5002/healthz',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: "npx next dev -p 3100",
      url: FRONTEND,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { NEXT_PUBLIC_API_URL: BACKEND },
    },
  ],
});
