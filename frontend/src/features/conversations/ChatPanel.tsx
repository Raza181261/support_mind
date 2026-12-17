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
      <section className="flex min-h-0 items-center justify-center bg-slate-50 px-6 text-center">
        <div className="max-w-sm">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-teal-100 text-teal-800">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              className="size-7"
            >
              <path
                d="M4 5.75A2.75 2.75 0 0 1 6.75 3h10.5A2.75 2.75 0 0 1 20 5.75v7.5A2.75 2.75 0 0 1 17.25 16H10l-5 4v-4.5A2.75 2.75 0 0 1 4 13.25v-7.5Z"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.7"
              />
              <path
                d="M8 8h8M8 11.5h5"
                stroke="currentColor"
                strokeLinecap="round"
                strokeWidth="1.7"
              />
            </svg>
          </span>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            Select a conversation to start
          </h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">
            Choose a customer from your inbox to read the conversation and
            reply.
          </p>
        </div>
      </section>
    );
  }

  const conversationId = conversation.id;
  const closed = conversation.status === "closed";
  const assignedToMe = conversation.assignedAgentId === myId;

  return (
    <section className="flex min-h-0 flex-col bg-white">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-teal-100 text-sm font-bold text-teal-800">
            {customerLabel(conversation) === "Guest"
              ? "G"
              : customerLabel(conversation).replace("Guest ", "").slice(0, 2)}
          </span>
          <div className="min-w-0">
            <h2 className="truncate font-semibold text-slate-900">
              {customerLabel(conversation)}
            </h2>
            <span
              className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                conversation.status === "escalated"
                  ? "bg-amber-100 text-amber-800"
                  : conversation.status === "closed"
                    ? "bg-slate-200 text-slate-700"
                    : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {conversation.status}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!closed && !assignedToMe && (
            <button
              type="button"
              onClick={() => void dispatch(assignToMe(conversationId))}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-900 hover:bg-slate-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 sm:text-sm"
            >
              Assign to me
            </button>
          )}
          {!closed && (
            <button
              type="button"
              onClick={() => void dispatch(closeConversation(conversationId))}
              className="cursor-pointer rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition hover:border-rose-800 hover:bg-rose-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 focus-visible:ring-offset-2 sm:text-sm"
            >
              Close conversation
            </button>
          )}
        </div>
      </header>

      <MessageList messages={messages} viewer="staff" />
      {customerTyping && (
        <p className="px-5 pb-2 text-xs font-medium text-slate-500">
          Customer is typing…
        </p>
      )}

      {closed ? (
        <p className="border-t border-slate-200 bg-slate-50 p-4 text-center text-sm text-slate-500">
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
