"use client";

import { useEffect, useRef } from "react";
import { citationTitles } from "@/lib/citations";
import { formatTime } from "@/lib/labels";
import type { Message } from "@/lib/types";

type Props = { messages: Message[]; viewer: "staff" | "customer" };

export function MessageList({ messages, viewer }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Keep the newest message in view
  useEffect(() => {
    const element = containerRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages.length]);

  return (
    <div
      ref={containerRef}
      role="log"
      aria-label="Chat history"
      className="chat-scrollbar min-h-0 min-w-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto overscroll-contain bg-slate-50/70 p-4 scroll-smooth sm:p-5"
    >
      {messages.map((message) => {
        const mine =
          viewer === "staff"
            ? message.senderType === "agent"
            : message.senderType === "customer";
        const senderLabel =
          message.senderType === "ai"
            ? "AI assistant"
            : mine
              ? "You"
              : viewer === "staff"
                ? "Customer"
                : "Support";
        const sources =
          message.senderType === "ai" ? citationTitles(message.citations) : [];
        return (
          <div
            key={message.id}
            className={`flex ${mine ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl border px-4 py-3 text-sm shadow-sm sm:max-w-[75%] ${
                mine
                  ? "border-teal-800 bg-teal-700 text-white"
                  : message.senderType === "ai"
                    ? "border-teal-200 bg-teal-50 text-slate-900"
                    : "border-slate-200 bg-white text-slate-900"
              }`}
            >
              <p
                className={`mb-1.5 text-[10px] font-semibold uppercase tracking-wide ${
                  mine ? "text-teal-100" : "text-slate-500"
                }`}
              >
                {senderLabel}
              </p>
              <p className="whitespace-pre-wrap break-words">
                {message.content}
              </p>
              {sources.length > 0 && (
                <p className="mt-2 border-t border-current/10 pt-2 text-xs opacity-80">
                  Source: {sources.join(", ")}
                </p>
              )}
              <p
                className={`mt-2 text-[10px] ${
                  mine ? "text-teal-100" : "text-slate-500"
                }`}
              >
                {message.senderType === "ai"
                  ? "AI · "
                  : mine
                    ? "You · "
                    : viewer === "customer"
                      ? "Support · "
                    : ""}
                {formatTime(message.createdAt)}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
