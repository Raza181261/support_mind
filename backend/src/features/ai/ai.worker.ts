import { env } from "../../config/env";
import { TOPICS } from "../../config/kafka";
import { keepStarting, startConsumer } from "../../config/kafkaConsumer";
import { parseAiMessage } from "./ai.bridge";
import { handleCustomerMessage } from "./ai.service";

export const startAiWorker = () =>
  startConsumer({
    groupId: env.aiConsumerGroup,
    topic: TOPICS.messageCreated,
    sessionTimeoutMs: 120_000, // a retrieval plus a model call can take a while
    handler: async ({ value, heartbeat }) => {
      const message = parseAiMessage(value);
      if (!message) {
        console.error("[ai] ignoring a malformed message");
        return;
      }
      try {
        await heartbeat();
        const result = await handleCustomerMessage(message.messageId);
        if (env.nodeEnv !== "test")
          console.log(`[ai] message ${message.messageId}: ${result}`);
      } catch (error) {
        // One bad message must never block the ones behind it. A human can still answer this one.
        console.error(
          "[ai] could not handle message",
          message.messageId,
          error,
        );
      }
    },
  });

export const runAiWorker = () => keepStarting("ai", startAiWorker);
