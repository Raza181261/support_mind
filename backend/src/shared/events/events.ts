import { EventEmitter } from "events";
import type {
  Conversation,
  Message,
} from "../../features/conversations/conversations.types";
import type { TicketView } from '../../features/ai/ai.types';

// Everything the app can announce, and what data comes with it
export type AppEvents = {
  "conversation.created": { tenantId: string; conversation: Conversation };
  "conversation.updated": { tenantId: string; conversation: Conversation };
  "message.created": { tenantId: string; message: Message };
  'ticket.created': { tenantId: string; ticket: TicketView };
    'ticket.updated': { tenantId: string; ticket: TicketView };
  'assistant.working': { tenantId: string; conversationId: string; working: boolean };
};

type Listener<K extends keyof AppEvents> = (payload: AppEvents[K]) => void;

class EventBus {
  private emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(50);
  }

  // Returns a function that stops listening
  on<K extends keyof AppEvents>(event: K, listener: Listener<K>): () => void {
    this.emitter.on(event, listener);
    return () => {
      this.emitter.off(event, listener);
    };
  }

  // Each listener runs on its own, so one broken listener cannot stop the others
  // or break the request that made the announcement.
  emit<K extends keyof AppEvents>(event: K, payload: AppEvents[K]): void {
    for (const listener of this.emitter.listeners(event)) {
      try {
        (listener as Listener<K>)(payload);
      } catch (error) {
        console.error(`[events] a listener for "${event}" failed:`, error);
      }
    }
  }
}

export const events = new EventBus();
