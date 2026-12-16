import { z } from "zod";
import type {
  AiSettings,
  Decision,
  EscalationReason,
  Outcome,
  Passage,
  Priority,
} from "./ai.types";

const decisionSchema = z.object({
  intent: z.enum(["question", "small_talk", "human_request", "complaint"]),
  answer: z.string().default(""),
  used_passages: z.array(z.number().int()).default([]),
  confidence: z.number().min(0).max(1),
  escalate: z.boolean().default(false),
  summary: z.string().default(""),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
});

// The model may add chatter or code fences around its JSON, so we cut out the { ... } part.
// Anything that does not validate returns null, and the caller hands the customer to a human.
export function parseDecision(text: string): Decision | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;

  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }

  const parsed = decisionSchema.safeParse(raw);
  if (!parsed.success) return null;

  const d = parsed.data;
  return {
    intent: d.intent,
    answer: d.answer.trim(),
    usedPassages: d.used_passages,
    confidence: d.confidence,
    escalate: d.escalate,
    summary: d.summary.trim().slice(0, 500),
    priority: d.priority,
  };
}

// Fixed texts: predictable, and no extra model call
const HANDOFF: Record<EscalationReason, string> = {
  customer_requested:
    "Of course. I am connecting you with a support agent, who will reply here shortly.",
  complaint:
    "I am sorry about this. I am passing your message to a support agent, who will reply here shortly.",
  low_confidence:
    "I am not sure I can answer this correctly, so I am connecting you with a support agent, who will reply here shortly.",
  no_knowledge:
    "I could not find this in our help articles, so I am connecting you with a support agent, who will reply here shortly.",
  ai_error:
    "I am having trouble right now, so I am connecting you with a support agent, who will reply here shortly.",
  ai_busy:
    "We are very busy at the moment, so I am connecting you with a support agent, who will reply here shortly.",
};

export const MAX_REPLY_CHARS = 1500;

const RANK: Record<Priority, number> = {
  low: 0,
  medium: 1,
  high: 2,
  urgent: 3,
};
const atLeast = (priority: Priority, minimum: Priority): Priority =>
  RANK[priority] >= RANK[minimum] ? priority : minimum;

export function escalationOutcome(
  reason: EscalationReason,
  question: string,
  summary = "",
  priority: Priority = "medium",
): Outcome {
  return {
    kind: "escalate",
    reason,
    reply: HANDOFF[reason],
    priority,
    summary: summary || `Customer asked: ${question.slice(0, 300)}`,
  };
}

// The model's opinion is one signal. These rules make the final call.
export function decideOutcome(
  decision: Decision,
  passages: Passage[],
  settings: AiSettings,
  question: string,
): Outcome {
  const escalate = (
    reason: EscalationReason,
    priority: Priority = decision.priority,
  ) => escalationOutcome(reason, question, decision.summary, priority);

  if (decision.intent === "human_request")
    return escalate("customer_requested");
  if (decision.intent === "complaint")
    return escalate("complaint", atLeast(decision.priority, "high"));

  if (decision.intent === "small_talk") {
    if (decision.escalate || !decision.answer)
      return escalate("low_confidence");
    return {
      kind: "answer",
      reply: decision.answer.slice(0, MAX_REPLY_CHARS),
      citations: [],
    };
  }

  // A question: it must be backed by a passage that is close enough, and the model must be sure
  const cited = [...new Set(decision.usedPassages)]
    .map((number) => passages[number - 1])
    .filter((passage): passage is Passage => passage !== undefined);
  const bestScore = Math.max(0, ...cited.map((passage) => passage.score));

  if (cited.length === 0 || bestScore < settings.minMatchScore)
    return escalate("no_knowledge");
  if (
    decision.escalate ||
    !decision.answer ||
    decision.confidence < settings.minConfidence
  ) {
    return escalate("low_confidence");
  }

  return {
    kind: "answer",
    reply: decision.answer.slice(0, MAX_REPLY_CHARS),
    citations: cited.map(({ chunkId, sourceId, title, score }) => ({
      chunkId,
      sourceId,
      title,
      score,
    })),
  };
}
