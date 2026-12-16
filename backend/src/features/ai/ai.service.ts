import { events } from "../../shared/events/events";
import { consumeRateLimit } from "../../shared/utils/rateLimiter";
import { RULES } from "../../shared/utils/rateLimitRules";
import * as conversations from "../conversations/conversations.service";
import * as repo from "./ai.repository";
import { resolveAiSettings } from "./ai.settings";
import type { Outcome, TicketView } from "./ai.types";
import { escalationOutcome } from "./decision";
import { askModel } from "./llm";
import { retrieveForTenant } from "./retriever";
import { createSupportAgent, type SupportAgent } from "./support.agent";

export type AiResult = "answered" | "escalated" | "skipped";

// A message older than this is not answered (for example when the worker was down for a long time)
const MAX_MESSAGE_AGE_MS = 10 * 60_000;
const HISTORY_TURNS = 6;

let agent: SupportAgent | null = null;

export function getSupportAgent(): SupportAgent {
  if (!agent) {
    agent = createSupportAgent({
      retrieve: retrieveForTenant,
      ask: (messages) => askModel(messages),
    });
  }
  return agent;
}

// Tests swap in their own agent. null goes back to the real one.
export function setSupportAgent(replacement: SupportAgent | null): void {
  agent = replacement;
}

// function toTicketView(row: repo.TicketRecord): TicketView {
//   return {
//     id: row.id,
//     conversationId: row.conversation_id,
//     status: row.status,
//     priority: row.priority,
//     reason: row.reason,
//     summary: row.summary,
//     createdAt: row.created_at,
//   };
// }

function toTicketView(
  row: repo.TicketRecord,
  customerId: string | null,
): TicketView {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    customerId,
    status: row.status,
    priority: row.priority,
    reason: row.reason,
    summary: row.summary,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function act(
  context: repo.MessageContext,
  outcome: Outcome,
): Promise<AiResult> {
  const tenantId = context.tenant_id;
  const conversationId = context.conversation_id;

  if (outcome.kind === "answer") {
    await conversations.postAiMessage(
      tenantId,
      conversationId,
      outcome.reply,
      outcome.citations,
    );
    return "answered";
  }

  const { ticket, created } = await repo.createTicket({
    tenantId,
    conversationId,
    reason: outcome.reason,
    priority: outcome.priority,
    summary: outcome.summary,
  });
  await conversations.escalateConversation(tenantId, conversationId);

  if (created) {
    await conversations.postAiMessage(
      tenantId,
      conversationId,
      outcome.reply,
      null,
    );
    // events.emit("ticket.created", { tenantId, ticket: toTicketView(ticket) });

    events.emit("ticket.created", {
      tenantId,
      ticket: toTicketView(ticket, context.customer_id ?? null),
    });
  }
  return "escalated";
}

// The whole job for one customer message: should the AI answer, and if so, answer or hand over
export async function handleCustomerMessage(
  messageId: string,
): Promise<AiResult> {
  const context = await repo.loadMessageContext(messageId);
  if (!context || context.sender_type !== "customer") return "skipped";
  if (context.status !== "open" || context.assigned_agent_id) return "skipped"; // closed, or a human has it
  if (!resolveAiSettings(context.settings).enabled) return "skipped";
  if (
    Date.now() - new Date(context.message_created_at).getTime() >
    MAX_MESSAGE_AGE_MS
  )
    return "skipped";
  if (await repo.hasLaterReply(context.conversation_id, messageId))
    return "skipped";

  const question = context.content;
  const limit = await consumeRateLimit(RULES.aiReply, context.tenant_id);
  if (!limit.allowed)
    return act(context, escalationOutcome("ai_busy", question));

  // const history = await repo.recentHistory(
  //   context.conversation_id,
  //   messageId,
  //   HISTORY_TURNS,
  // );
  // const outcome = await getSupportAgent().run({
  //   tenantId: context.tenant_id,
  //   question,
  //   history,
  //   settings: resolveAiSettings(context.settings),
  // });
  // return act(context, outcome);

    const history = await repo.recentHistory(context.conversation_id, messageId, HISTORY_TURNS);
  const working = { tenantId: context.tenant_id, conversationId: context.conversation_id };

  events.emit('assistant.working', { ...working, working: true });
  try {
    const outcome = await getSupportAgent().run({
      tenantId: context.tenant_id,
      question,
      history,
      settings: resolveAiSettings(context.settings),
    });
    return await act(context, outcome);
  } finally {
    events.emit('assistant.working', { ...working, working: false });
  }
}
