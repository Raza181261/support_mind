"use client";

import { customerLabel } from "@/lib/labels";
import { emitTyping } from "@/lib/socket";
import type { Message } from "@/lib/types";
import { MessageInput } from "@/shared/chat/MessageInput";
import { MessageList } from "@/shared/chat/MessageList";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  assignToMe,
  closeConversation,
  sendMessage,
} from "./conversationsSlice";

const NO_MESSAGES: Message[] = [];

export function ChatPanel() {
  const dispatch = useAppDispatch();
  const conversation = useAppSelector((s) =>
    s.conversations.items.find((c) => c.id === s.conversations.selectedId),
  );
  const messages =
    useAppSelector((s) =>
      conversation ? s.conversations.messages[conversation.id] : undefined,
    ) ?? NO_MESSAGES;
  const customerTyping = useAppSelector((s) =>
    conversation ? Boolean(s.conversations.typing[conversation.id]) : false,
  );
  const myId = useAppSelector((s) => s.auth.user?.id);

  if (!conversation) {
    return (
      <section className="flex items-center justify-center text-slate-500">
        Select a conversation to start
      </section>
    );
  }

  const conversationId = conversation.id;
  const closed = conversation.status === "closed";
  const assignedToMe = conversation.assignedAgentId === myId;

  return (
    <section className="flex min-h-0 flex-col bg-white">
      <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div>
          <h2 className="font-medium">{customerLabel(conversation)}</h2>
          <p className="text-xs text-slate-500">{conversation.status}</p>
        </div>
        <div className="flex gap-2">
          {!closed && !assignedToMe && (
            <button
              type="button"
              onClick={() => void dispatch(assignToMe(conversationId))}
              className="rounded-md border border-slate-300 px-3 py-1 text-sm"
            >
              Assign to me
            </button>
          )}
          {!closed && (
            <button
              type="button"
              onClick={() => void dispatch(closeConversation(conversationId))}
              className="rounded-md border border-slate-300 px-3 py-1 text-sm"
            >
              Close conversation
            </button>
          )}
        </div>
      </header>

      <MessageList messages={messages} viewer="staff" />
      {customerTyping && (
        <p className="px-4 pb-1 text-xs text-slate-500">Customer is typing…</p>
      )}

      {closed ? (
        <p className="border-t border-slate-200 p-3 text-sm text-slate-500">
          This conversation is closed.
        </p>
      ) : (
        <MessageInput
          key={conversationId}
          placeholder="Reply to the customer…"
          onSend={async (text) => {
            await dispatch(
              sendMessage({ conversationId, content: text }),
            ).unwrap();
          }}
          onTyping={(isTyping) => emitTyping(conversationId, isTyping)}
        />
      )}
    </section>
  );
}
