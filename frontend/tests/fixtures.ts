import type { Conversation, Message, User } from '@/lib/types';

export const admin: User = { id: 'u-admin', tenantId: 't1', email: 'admin@acme.com', role: 'admin' };

export const signedInAdmin = { auth: { status: 'authenticated' as const, user: admin } };

export const conversation = (
  id: string,
  customerId: string,
  overrides: Partial<Conversation> = {}
): Conversation => ({
  id,
  status: 'open',
  customerId,
  assignedAgentId: null,
  createdAt: '2026-01-01T10:00:00.000Z',
  ...overrides,
});

export const message = (
  id: string,
  conversationId: string,
  senderType: Message['senderType'],
  content: string
): Message => ({
  id,
  conversationId,
  senderType,
  content,
  citations: null,
  createdAt: '2026-01-01T10:00:00.000Z',
});

// Looks like a JWT; only the expiry date inside matters for the frontend
export function fakeJwt(expiresInSeconds: number): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  return `${encode({ alg: 'HS256' })}.${encode({ exp })}.signature`;
}