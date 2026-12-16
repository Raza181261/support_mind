import { env } from '../../config/env';
import { ensureTopics, kafka, TOPICS } from '../../config/kafka';
import { processSource } from './ingestion.service';
import { parseIngestionMessage } from './knowledge.queue';

const JOIN_TIMEOUT_MS = 30_000;
let ready = false;
const log = (...args: unknown[]) => {
  if (env.nodeEnv !== 'test') console.log('[ingestion]', ...args);
};

export function isIngestionWorkerReady(): boolean {
  return ready;
}

// Resolves once the consumer has really joined its group, so nothing is missed afterwards
export async function startIngestionWorker(): Promise<{ stop: () => Promise<void> }> {
  await ensureTopics();

  // A long document can take longer than the default 30s session, so allow 90s and send heartbeats
  const consumer = kafka.consumer({ groupId: env.kafkaConsumerGroup, sessionTimeout: 90_000 });

  try {
    await consumer.connect();
    // fromBeginning: a brand-new group still receives messages published before it existed
    await consumer.subscribe({ topic: TOPICS.documentUploaded, fromBeginning: true });

    const joined = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out joining the consumer group')), JOIN_TIMEOUT_MS);
      const remove = consumer.on(consumer.events.GROUP_JOIN, () => {
        clearTimeout(timer);
        remove();
        resolve();
      });
    });
    joined.catch(() => undefined); // avoids an "unhandled rejection" if run() fails first

    await consumer.run({
      eachMessage: async ({ message, heartbeat }) => {
        const parsed = parseIngestionMessage(message.value);
        if (!parsed) {
          console.error('[ingestion] ignoring a malformed message');
          return;
        }
        const result = await processSource(parsed.sourceId, { onProgress: heartbeat });
        log(`source ${parsed.sourceId}: ${result}`);
      },
    });
    await joined;
    ready = true;
  } catch (error) {
    ready = false;
    await consumer.disconnect().catch(() => undefined);
    throw error;
  }

  return {
    stop: async () => {
      ready = false;
      await consumer.disconnect();
    },
  };
}

// Used by the API server: keeps trying every 10s until Kafka is reachable,
// so the API can start before (or without) Kafka.
export function runIngestionWorker(): { stop: () => Promise<void> } {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let worker: { stop: () => Promise<void> } | null = null;

  const attempt = async () => {
    try {
      const started = await startIngestionWorker();
      if (stopped) {
        await started.stop();
        return;
      }
      worker = started;
      log('worker ready');
    } catch (error) {
      console.error('[ingestion] could not start, retrying in 10s:', (error as Error).message);
      if (!stopped) timer = setTimeout(attempt, 10_000);
    }
  };
  void attempt();

  return {
    stop: async () => {
      stopped = true;
      clearTimeout(timer);
      await worker?.stop();
    },
  };
}