export type Intent = 'question' | 'small_talk' | 'human_request' | 'complaint';
export type Priority = 'low' | 'medium' | 'high' | 'urgent';
export type EscalationReason =
  | 'customer_requested'
  | 'complaint'
  | 'low_confidence'
  | 'no_knowledge'
  | 'ai_error'
  | 'ai_busy';

export type AiSettings = {
  enabled: boolean;
  minConfidence: number; // how sure the AI must say it is (0 to 1)
  minMatchScore: number; // how close the best passage must be to the question (0 to 1)
  maxPassages: number; // how many passages the AI gets to read
};

export type Passage = { chunkId: string; sourceId: string; title: string; content: string; score: number };
export type Citation = { chunkId: string; sourceId: string; title: string; score: number };
export type ChatTurn = { role: 'customer' | 'assistant'; content: string };

// What the model tells us (after validation)
export type Decision = {
  intent: Intent;
  answer: string;
  usedPassages: number[]; // 1-based numbers of the passages the answer is based on
  confidence: number;
  escalate: boolean;
  summary: string;
  priority: Priority;
};

// What we decide to DO
export type Outcome =
  | { kind: 'answer'; reply: string; citations: Citation[] }
  | { kind: 'escalate'; reason: EscalationReason; reply: string; summary: string; priority: Priority };

// export type TicketView = {
//   id: string;
//   conversationId: string;
//   status: string;
//   priority: Priority;
//   reason: EscalationReason | 'manual';
//   summary: string | null;
//   createdAt: Date;
// };



export type TicketView = {
  id: string;
  conversationId: string;
  customerId: string | null;
  status: string;
  priority: Priority;
  reason: EscalationReason | 'manual';
  summary: string | null;
  createdAt: Date;
  updatedAt: Date;
};