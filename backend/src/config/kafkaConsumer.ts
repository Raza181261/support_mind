import { ensureTopics, kafka } from "./kafka";

export type RunningConsumer = { stop: () => Promise<void> };
type MessageHandler = (message: {
  value: Buffer | null;
  heartbeat: () => Promise<void>;
}) => Promise<void>;

const JOIN_TIMEOUT_MS = 30_000;
const readyConsumers = new Set<string>();

function consumerKey(groupId: string, topic: string): string {
  return `${groupId}:${topic}`;
}

export function isConsumerReady(groupId: string, topic: string): boolean {
  return readyConsumers.has(consumerKey(groupId, topic));
}

// Resolves once the consumer has really joined its group, so nothing is missed afterwards
export async function startConsumer(options: {
  groupId: string;
  topic: string;
  sessionTimeoutMs?: number;
  handler: MessageHandler;
}): Promise<RunningConsumer> {
  await ensureTopics();
  const consumer = kafka.consumer({
    groupId: options.groupId,
    sessionTimeout: options.sessionTimeoutMs ?? 90_000,
  });
  const key = consumerKey(options.groupId, options.topic);

  try {
    await consumer.connect();
    await consumer.subscribe({ topic: options.topic, fromBeginning: true });

    const joined = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Timed out joining the consumer group")),
        JOIN_TIMEOUT_MS,
      );
      const remove = consumer.on(consumer.events.GROUP_JOIN, () => {
        clearTimeout(timer);
        readyConsumers.add(key);
        remove();
        resolve();
      });
    });
    joined.catch(() => undefined); // avoids an "unhandled rejection" if run() fails first

    await consumer.run({
      eachMessage: async ({ message, heartbeat }) =>
        options.handler({ value: message.value, heartbeat }),
    });
    await joined;
  } catch (error) {
    readyConsumers.delete(key);
    await consumer.disconnect().catch(() => undefined);
    throw error;
  }

  return {
    stop: async () => {
      readyConsumers.delete(key);
      await consumer.disconnect();
    },
  };
}

// Keeps trying every 10 seconds until Kafka is reachable, so the API can start before Kafka
export function keepStarting(
  name: string,
  start: () => Promise<RunningConsumer>,
): RunningConsumer {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: RunningConsumer | null = null;

  const attempt = async () => {
    try {
      const started = await start();
      if (stopped) {
        await started.stop();
        return;
      }
      running = started;
      console.log(`[${name}] worker ready`);
    } catch (error) {
      console.error(
        `[${name}] could not start, retrying in 10s:`,
        (error as Error).message,
      );
      if (!stopped) timer = setTimeout(attempt, 10_000);
    }
  };
  void attempt();

  return {
    stop: async () => {
      stopped = true;
      clearTimeout(timer);
      await running?.stop();
    },
  };
}
