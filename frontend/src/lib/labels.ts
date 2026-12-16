import type { Conversation } from "./types";

// The backend does not send customer names yet, so we show "Guest" plus the start of their id
export function customerLabel(
  conversation: Pick<Conversation, "customerId">,
): string {
  return conversation.customerId
    ? `Guest ${conversation.customerId.slice(0, 4).toUpperCase()}`
    : "Guest";
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
