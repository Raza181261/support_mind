import http from 'http';
import net from "node:net";
import app from './app';
import { pool } from './config/db';
import { env } from './config/env';
import { disconnectKafka } from './config/kafka';
import { closeRedis } from './config/redis';
import { registerAiBridge } from './features/ai/ai.bridge';
import { runAiWorker } from './features/ai/ai.worker';
import { registerAutomationBridge } from './features/automation/automation.bridge';
import { isAutomationConfigured } from './features/automation/automation.client';
import { runAutomationWorker } from './features/automation/automation.worker';
import { startDailySummaryScheduler } from './features/automation/daily.summary';
import { runIngestionWorker } from './features/knowledge/ingestion.worker';
import { createSocketServer } from './realtime/socket.server';

net.setDefaultAutoSelectFamily(false);
console.log(
  "[network] AutoSelectFamily:",
  net.getDefaultAutoSelectFamily(),
);

// Express and Socket.io share one HTTP server (and one port)
const httpServer = http.createServer(app);
const sockets = createSocketServer(httpServer);

// Customer messages are announced inside THIS process, so the bridge that passes them to Kafka always lives here.
const stopAiBridge = env.aiEnabled ? registerAiBridge() : null;

// In development the workers run inside the API. In containers WORKERS_IN_API=false,
// and `node dist/worker.js` runs them in their own process.
const here = env.workersInApi;
const automationOn = isAutomationConfigured();
const ingestionWorker = here && env.ingestionWorkerEnabled ? runIngestionWorker() : null;
const aiWorker = here && env.aiEnabled ? runAiWorker() : null;
const stopAutomationBridge = here && automationOn ? registerAutomationBridge() : null;
const automationWorker = here && automationOn ? runAutomationWorker() : null;
const stopSummaryScheduler = here && automationOn ? startDailySummaryScheduler() : null;

if (!here) console.log('[api] the background workers run in the separate worker process');
if (!automationOn) console.log('[automation] off (set N8N_WEBHOOK_BASE_URL and N8N_WEBHOOK_TOKEN to turn it on)');

httpServer.listen(env.port, () => {
  console.log(`Server running on http://localhost:${env.port}`);
});

async function shutdown(signal: string) {
  console.log(`${signal} received, shutting down...`);
  setTimeout(() => process.exit(1), 10_000).unref(); // never hang forever
  stopSummaryScheduler?.();
  stopAutomationBridge?.();
  stopAiBridge?.();
  await automationWorker?.stop();
  await aiWorker?.stop();
  await ingestionWorker?.stop();
  await sockets.close();
  await disconnectKafka();
  await pool.end();
  await closeRedis();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));