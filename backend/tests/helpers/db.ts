import { pool } from '../../src/config/db';
import { redis, closeRedis } from '../../src/config/redis';
import { disconnectKafka } from '../../src/config/kafka';

export async function truncateAllTables() {
  await pool.query(`
    TRUNCATE TABLE
      refresh_tokens, feedback, tickets, messages, conversations,
      knowledge_chunks, knowledge_sources,
      oauth_accounts, users, tenants
    CASCADE
  `);
}

export async function flushRedis() {
  await redis.flushdb(); // test Redis database only (the setup file checks this)
}

export async function closeDb() {
  await disconnectKafka();
  await pool.end();
  await closeRedis();
}