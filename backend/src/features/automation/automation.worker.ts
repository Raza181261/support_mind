import { env } from '../../config/env';
import { publishJson, TOPICS } from '../../config/kafka';
import { keepStarting, startConsumer } from '../../config/kafkaConsumer';
import { parseTicketMessage } from './automation.bridge';
import { notifyTicketEscalated } from './automation.notifier';

export const startAutomationWorker = () =>
  startConsumer({
    groupId: env.automationConsumerGroup,
    topic: TOPICS.ticketEscalated,
    handler: async ({ value, heartbeat }) => {
      const message = parseTicketMessage(value);
      if (!message) {
        console.error('[automation] ignoring a malformed message');
        return;
      }
      try {
        await heartbeat();
        const result = await notifyTicketEscalated(message.ticketId);
        if (env.nodeEnv !== 'test') console.log(`[automation] ticket ${message.ticketId}: ${result}`);
      } catch (error) {
        // After the retries: park the alert in the dead-letter topic and move on to the next one
        const reason = (error as Error).message;
        console.error(`[automation] giving up on ticket ${message.ticketId}: ${reason}`);
        await publishJson(TOPICS.ticketEscalatedDead, message.ticketId, {
          ...message,
          error: reason,
          failedAt: new Date().toISOString(),
        }).catch((deadError) => console.error('[automation] could not write to the dead-letter topic:', deadError));
      }
    },
  });

export const runAutomationWorker = () => keepStarting('automation', startAutomationWorker);