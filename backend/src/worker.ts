import { Emitter } from '@socket.io/redis-emitter';
import { pool } from './config/db';
import { env } from './config/env';
import { disconnectKafka } from './config/kafka';
import { closeRedis, redis } from './config/redis';
import { runAiWorker } from './features/ai/ai.worker';
import { registerAutomationBridge } from './features/automation/automation.bridge';
import { isAutomationConfigured } from './features/automation/automation.client';
import { runAutomationWorker } from './features/automation/automation.worker';
import { startDailySummaryScheduler } from './features/automation/daily.summary';
import { runIngestionWorker } from './features/knowledge/ingestion.worker';
import { registerBroadcasts } from './realtime/socket.broadcast';
import { startHealthServer } from './workerHealth';

// The workers have no browser connections of their own. Everything they announce (a new AI message,
// a new ticket) goes through Redis to the API servers, which hold the sockets.
const wants = (type: string) => env.workerTypes.includes(type);
const stops: Array<() => unknown> = [registerBroadcasts(new Emitter(redis))];

// Kubernetes asks the worker "alive?" and "ready?" on this port (off unless WORKER_HEALTH_PORT is set)
if (env.workerHealthPort > 0) {
  const health = startHealthServer({
    port: env.workerHealthPort,
    ready: async () => {
      await pool.query('SELECT 1');
      await redis.ping();
    },
  });
  stops.push(() => health.close());
}


if (wants('ingestion') && env.ingestionWorkerEnabled) {
  const worker = runIngestionWorker();
  stops.push(() => worker.stop());
}

if (wants('ai') && env.aiEnabled) {
  const worker = runAiWorker();
  stops.push(() => worker.stop());
  // Tickets are created here, so the alert for n8n is queued from this process
  if (isAutomationConfigured()) stops.push(registerAutomationBridge());
}

if (wants('automation') && isAutomationConfigured()) {
  const worker = runAutomationWorker();
  stops.push(() => worker.stop(), startDailySummaryScheduler());
}

console.log(`[worker] started: ${env.workerTypes.join(', ')}`);

async function shutdown(signal: string) {
  console.log(`[worker] ${signal} received, shutting down...`);
  setTimeout(() => process.exit(1), 10_000).unref(); // never hang forever
  for (const stop of stops) await stop();
  await disconnectKafka();
  await pool.end();
  await closeRedis();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));