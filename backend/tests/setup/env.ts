import dotenv from 'dotenv';

dotenv.config({ path: '.env.test' });
process.env.NODE_ENV = 'test';

const dbUrl = process.env.DATABASE_URL ?? '';
if (!dbUrl.endsWith('_test')) {
  throw new Error(
    `Refusing to run tests: DATABASE_URL must point to a *_test database, got "${dbUrl}"`
  );
}

const redisUrl = process.env.REDIS_URL ?? '';
if (!redisUrl.endsWith('/1')) {
  throw new Error(
    `Refusing to run tests: REDIS_URL must use Redis database /1, got "${redisUrl}"`
  );
}

// Every test file gets its own Kafka topics and consumer group,
// so one run (or file) can never see another's messages
const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
process.env.KAFKA_TOPIC_PREFIX = `test.${runId}.`;
process.env.KAFKA_CONSUMER_GROUP = `supportmind-test-${runId}`;
process.env.AI_CONSUMER_GROUP = `supportmind-test-ai-${runId}`;
process.env.AUTOMATION_CONSUMER_GROUP = `supportmind-test-automation-${runId}`;