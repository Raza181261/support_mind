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
      className="flex-1 space-y-2 overflow-y-auto p-4"
    >
      {messages.map((message) => {
        const mine =
          viewer === "staff"
            ? message.senderType === "agent"
            : message.senderType === "customer";
        const sources =
          message.senderType === "ai" ? citationTitles(message.citations) : [];
        return (
          <div
            key={message.id}
            className={`flex ${mine ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${
                mine
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-900"
              }`}
            >
              <p className="whitespace-pre-wrap break-words">
                {message.content}
              </p>
              {sources.length > 0 && (
                <p className="mt-1 text-[10px] opacity-70">
                  Source: {sources.join(", ")}
                </p>
              )}
              <p className="mt-1 text-[10px] opacity-70">
                {message.senderType === "ai" ? "AI · " : ""}
                {formatTime(message.createdAt)}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
