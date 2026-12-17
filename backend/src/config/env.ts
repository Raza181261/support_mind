import dotenv from "dotenv";
dotenv.config();

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is missing in .env`);
  }
  return value;
}

function requiredSecret(name: string): string {
  const value = required(name);
  if (value.length < 32) {
    throw new Error(`${name} must be at least 32 characters`);
  }
  return value;
}

const embeddingProvider =
  process.env.EMBEDDING_PROVIDER === "fake" ? "fake" : "server";
if (embeddingProvider === "fake" && process.env.NODE_ENV === "production") {
  throw new Error("EMBEDDING_PROVIDER=fake is for automated tests only");
}

const llmProvider = process.env.LLM_PROVIDER === "fake" ? "fake" : "server";
if (llmProvider === "fake" && process.env.NODE_ENV === "production") {
  throw new Error("LLM_PROVIDER=fake is for automated tests only");
}

// Like Number(...) || fallback, but 0 is a valid value (midnight, no delay)
function numberFrom(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

const googleRedirectDefault = `http://localhost:${Number(process.env.PORT) || 5000}/api/auth/google/callback`;

// These four only exist so automated tests can use a fake Google. Never in production.
if (
  process.env.NODE_ENV === "production" &&
  (process.env.GOOGLE_AUTH_URL ||
    process.env.GOOGLE_TOKEN_URL ||
    process.env.GOOGLE_JWKS_URL ||
    process.env.GOOGLE_ISSUER)
) {
  throw new Error(
    "GOOGLE_AUTH_URL, GOOGLE_TOKEN_URL, GOOGLE_JWKS_URL and GOOGLE_ISSUER are for automated tests only",
  );
}

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || "development",
  clientUrl: process.env.CLIENT_URL || "http://localhost:3000",
  databaseUrl: required("DATABASE_URL"),
  redisUrl: required("REDIS_URL"),
  jwtAccessSecret: requiredSecret("JWT_ACCESS_SECRET"),
  accessTokenTtlSeconds: Number(process.env.ACCESS_TOKEN_TTL_SECONDS) || 900,
  guestTokenTtlSeconds: Number(process.env.GUEST_TOKEN_TTL_SECONDS) || 86400,
  refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS) || 7,
  rateLimitEnabled: process.env.RATE_LIMIT_ENABLED !== "false",

  kafkaBrokers: (process.env.KAFKA_BROKERS ?? "localhost:9092")
    .split(",")
    .map((b) => b.trim())
    .filter(Boolean),
  kafkaTopicPrefix: process.env.KAFKA_TOPIC_PREFIX ?? "",
  kafkaConsumerGroup:
    process.env.KAFKA_CONSUMER_GROUP ?? "supportmind-ingestion",

  ingestionWorkerEnabled: process.env.INGESTION_WORKER !== "false",

  // Embeddings through OpenRouter (any server that speaks the OpenAI embeddings format works)
  embeddingUrl: process.env.EMBEDDING_URL ?? "https://openrouter.ai/api",
  embeddingModel:
    process.env.EMBEDDING_MODEL ?? "nvidia/nemotron-3.5-embed-1b:free",
  embeddingDimensions: Number(process.env.EMBEDDING_DIMENSIONS) || 2048,
  embeddingApiKey:
    process.env.EMBEDDING_API_KEY ?? process.env.OPENROUTER_API_KEY ?? "",
  embeddingQueryPrefix: process.env.EMBEDDING_QUERY_PREFIX ?? "",
  embeddingDocumentPrefix: process.env.EMBEDDING_DOCUMENT_PREFIX ?? "",
  embeddingBatchSize: Number(process.env.EMBEDDING_BATCH_SIZE) || 32,
  embeddingTimeoutMs: Number(process.env.EMBEDDING_TIMEOUT_MS) || 60_000,
  embeddingProvider,

  aiEnabled: process.env.AI_ENABLED !== "false",
  aiConsumerGroup: process.env.AI_CONSUMER_GROUP ?? "supportmind-ai",
  llmModel: process.env.LLM_MODEL ?? "baidu/ernie-5.5-flash-preview:free",

  llmProvider,

  llmBaseUrl: process.env.LLM_BASE_URL ?? "https://openrouter.ai/api/v1",
  llmApiKey: process.env.LLM_API_KEY ?? process.env.OPENROUTER_API_KEY ?? "",
  llmTimeoutMs: Number(process.env.LLM_TIMEOUT_MS) || 45_000,
  llmMaxTokens: Number(process.env.LLM_MAX_TOKENS) || 1500,

  // Used by the AI chat model in Phase 8
  openRouterApiKey: process.env.OPENROUTER_API_KEY ?? "",

  // n8n automation: alerts and daily summaries (off until the first two are set)
  automationBaseUrl: process.env.N8N_WEBHOOK_BASE_URL ?? "",
  automationToken: process.env.N8N_WEBHOOK_TOKEN ?? "",
  automationConsumerGroup:
    process.env.AUTOMATION_CONSUMER_GROUP ?? "supportmind-automation",
  automationTimeoutMs: numberFrom("AUTOMATION_TIMEOUT_MS", 10_000),
  automationMaxAttempts: numberFrom("AUTOMATION_MAX_ATTEMPTS", 4),
  automationRetryDelayMs: numberFrom("AUTOMATION_RETRY_DELAY_MS", 1000),
  dailySummaryHourUtc: numberFrom("DAILY_SUMMARY_HOUR_UTC", 8),

  // Google login (Authorization Code flow). Off until the client id and secret are set.
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
  googleRedirectUri: process.env.GOOGLE_REDIRECT_URI ?? googleRedirectDefault,
  googleAuthUrl:
    process.env.GOOGLE_AUTH_URL ??
    "https://accounts.google.com/o/oauth2/v2/auth",
  googleTokenUrl:
    process.env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token",
  googleJwksUrl:
    process.env.GOOGLE_JWKS_URL ?? "https://www.googleapis.com/oauth2/v3/certs",
  googleIssuers: (
    process.env.GOOGLE_ISSUER ??
    "https://accounts.google.com,accounts.google.com"
  )
    .split(",")
    .map((issuer) => issuer.trim())
    .filter(Boolean),

  // Running behind Nginx or a load balancer
  trustProxy: numberFrom("TRUST_PROXY", 0), // how many proxies are in front of the API (Nginx = 1)
  cookieSecure: process.env.COOKIE_SECURE
    ? process.env.COOKIE_SECURE === "true"
    : process.env.NODE_ENV === "production",
  // Where the background workers run: inside the API (development), or in their own process (containers)
  workersInApi: process.env.WORKERS_IN_API !== "false",
  workerTypes: (process.env.WORKER_TYPES ?? "ingestion,ai,automation")
    .split(",")
    .map((type) => type.trim())
    .filter(Boolean),


    workerHealthPort: numberFrom('WORKER_HEALTH_PORT', 0), // 0 = no health server (development)

  maxUploadBytes: 10 * 1024 * 1024,
};
