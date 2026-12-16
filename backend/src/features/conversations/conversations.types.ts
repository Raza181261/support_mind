export type ConversationStatus = "open" | "escalated" | "closed";
export type SenderType = "customer" | "ai" | "agent";

// Database rows (snake_case)
export type ConversationRecord = {
  id: string;
  tenant_id: string;
  customer_id: string | null;
  assigned_agent_id: string | null;
  status: ConversationStatus;
  created_at: Date;
};

export type MessageRecord = {
  id: string;
  conversation_id: string;
  sender_type: SenderType;
  content: string;
  citations: unknown;
  created_at: Date;
};

// Who is asking, and what they are allowed to see.
// Staff see the whole company; customers also match on customerId.
export type Scope = { tenantId: string; customerId?: string };

// What the API returns (camelCase)
export type Conversation = {
  id: string;
  status: ConversationStatus;
  customerId: string | null;
  assignedAgentId: string | null;
  createdAt: Date;
};

export type Message = {
  id: string;
  conversationId: string;
  senderType: SenderType;
  content: string;
  citations: unknown;
  createdAt: Date;
};
