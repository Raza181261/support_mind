import { publishJson, TOPICS } from "../../config/kafka";
import { events } from "../../shared/events/events";
import { isUuid } from "../../shared/utils/uuid";

export type AiMessage = {
  messageId: string;
  conversationId: string;
  tenantId: string;
};

// Services never talk to Kafka directly. This listens to the app's "message.created" event and
// passes customer messages on. If Kafka is down the customer's message is still saved and a
// human can answer it, the AI just stays quiet.
export function registerAiBridge(): () => void {
  return events.on("message.created", ({ tenantId, message }) => {
    if (message.senderType !== "customer") return; // AI and agent messages never loop back

    const payload: AiMessage = {
      messageId: message.id,
      conversationId: message.conversationId,
      tenantId,
    };
    publishJson(TOPICS.messageCreated, message.conversationId, payload).catch(
      (error) => {
        console.error(
          "[ai] could not queue a customer message for the assistant:",
          error,
        );
      },
    );
  });
}

export function parseAiMessage(raw: Buffer | null): AiMessage | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw.toString("utf8"));
    if (
      isUuid(data?.messageId) &&
      isUuid(data?.conversationId) &&
      isUuid(data?.tenantId)
    ) {
      return {
        messageId: data.messageId,
        conversationId: data.conversationId,
        tenantId: data.tenantId,
      };
    }
  } catch {
    // not JSON
  }
  return null;
}
