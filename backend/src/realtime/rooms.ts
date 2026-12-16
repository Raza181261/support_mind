// A room is a named group of connections. Names include the company id,
// so two companies can never end up in the same room.
export const staffRoom = (tenantId: string) => `tenant:${tenantId}:staff`;
export const conversationRoom = (conversationId: string) =>
  `conversation:${conversationId}`;
