import { Kafka, Partitioners, logLevel, type Producer } from "kafkajs";
import { env } from "./env";

// Topic names live in one place. The prefix keeps test topics apart from real ones.
export const TOPICS = {
  documentUploaded: `${env.kafkaTopicPrefix}document.uploaded`,
  messageCreated: `${env.kafkaTopicPrefix}message.created`,
    ticketEscalated: `${env.kafkaTopicPrefix}ticket.escalated`,
  ticketEscalatedDead: `${env.kafkaTopicPrefix}ticket.escalated.dead`,
};

export const kafka = new Kafka({
  clientId: "supportmind",
  brokers: env.kafkaBrokers,
  logLevel: logLevel.ERROR,
  retry: { initialRetryTime: 200, retries: 4 }, // fail within seconds when Kafka is down
});

// Creating a topic that already exists does nothing, so this is safe to call every time
// export async function ensureTopics(): Promise<void> {
//   const admin = kafka.admin();
//   await admin.connect();
//   try {
//     await admin.createTopics({
//       waitForLeaders: true,
//       topics: Object.values(TOPICS).map((topic) => ({
//         topic,
//         numPartitions: 3,
//       })),
//     });
//   } finally {
//     await admin.disconnect();
//   }
// }

let ensuring: Promise<void> | null = null;

// Creates the topics that are missing. Runs once per process, and every caller shares that run.
export function ensureTopics(): Promise<void> {
  if (!ensuring) {
    ensuring = (async () => {
      const admin = kafka.admin();
      await admin.connect();
      try {
        const existing = new Set(await admin.listTopics());
        const missing = Object.values(TOPICS).filter((topic) => !existing.has(topic));
        if (missing.length > 0) {
          await admin.createTopics({
            waitForLeaders: true,
            topics: missing.map((topic) => ({ topic, numPartitions: 3 })),
          });
        }
      } finally {
        await admin.disconnect();
      }
    })().catch((error) => {
      ensuring = null; // if Kafka was down, the next call tries again
      throw error;
    });
  }
  return ensuring;
}

let producer: Producer | null = null;
let connecting: Promise<Producer> | null = null;

// One shared producer, connected on first use
async function getProducer(): Promise<Producer> {
  if (producer) return producer;
  if (!connecting) {
    connecting = (async () => {
      await ensureTopics();
      const created = kafka.producer({
        createPartitioner: Partitioners.DefaultPartitioner,
        allowAutoTopicCreation: false,
      });
      await created.connect();
      producer = created;
      return created;
    })().finally(() => {
      connecting = null;
    });
  }
  return connecting;
}

// The key decides the partition: messages with the same key stay in order
export async function publishJson(
  topic: string,
  key: string,
  payload: unknown,
): Promise<void> {
  const active = await getProducer();
  try {
    await active.send({
      topic,
      acks: -1,
      messages: [{ key, value: JSON.stringify(payload) }],
    });
  } catch (error) {
    producer = null; // reconnect on the next call
    await active.disconnect().catch(() => undefined);
    throw error;
  }
}

export async function disconnectKafka(): Promise<void> {
  const active = producer;
  producer = null;
  if (active) await active.disconnect();
}
