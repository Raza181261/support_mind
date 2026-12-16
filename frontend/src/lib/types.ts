export type Role = "customer" | "agent" | "admin" | "super_admin";

export type User = {
  id: string;
  tenantId: string | null;
  email: string | null;
  role: Role;
};
export type AuthResponse = { user: User; accessToken: string };

export type ConversationStatus = "open" | "escalated" | "closed";
export type Conversation = {
  id: string;
  status: ConversationStatus;
  customerId: string | null;
  assignedAgentId: string | null;
  createdAt: string;
};

export type Citation = { chunkId: string; sourceId: string; title: string; score: number };

export type TicketStatus = 'open' | 'assigned' | 'in_progress' | 'resolved' | 'closed';
export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TicketReason =
  | 'customer_requested' | 'complaint' | 'low_confidence' | 'no_knowledge' | 'ai_error' | 'ai_busy' | 'manual';

export type Ticket = {
  id: string;
  conversationId: string;
  customerId: string | null;
  status: TicketStatus;
  priority: TicketPriority;
  reason: TicketReason;
  summary: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AiSettings = {
  enabled: boolean;
  minConfidence: number;
  minMatchScore: number;
  maxPassages: number;
};

export type Message = {
  id: string;
  conversationId: string;
  senderType: "customer" | "ai" | "agent";
  content: string;
  citations: Citation[] | null;
  createdAt: string;
};

export type StaffUser = {
  id: string;
  tenantId: string;
  email: string;
  role: "agent" | "admin";
  createdAt: string;
};



export type SourceStatus = 'pending' | 'processing' | 'ready' | 'failed';

export type KnowledgeSource = {
  id: string;
  title: string;
  filename: string;
  status: SourceStatus;
  chunkCount: number;
  sizeBytes: number | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SearchResult = {
  chunkId: string;
  sourceId: string;
  title: string;
  content: string;
  score: number;
};


export type Account = {
  email: string | null;
  role: Role;
  hasPassword: boolean;
  google: { linked: boolean };
};