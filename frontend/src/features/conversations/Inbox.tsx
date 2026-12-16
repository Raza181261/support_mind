"use client";

import { useEffect, useState } from "react";
import { customerLabel, formatTime } from "@/lib/labels";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchConversations, selectConversation } from "./conversationsSlice";

type Filter = "open" | "closed" | "all";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "closed", label: "Closed" },
  { value: "all", label: "All" },
];

export function Inbox() {
  const dispatch = useAppDispatch();
  const { items, selectedId, unread, loading, error } = useAppSelector(
    (s) => s.conversations,
  );
  const myId = useAppSelector((s) => s.auth.user?.id);
  const [filter, setFilter] = useState<Filter>("open");

  useEffect(() => {
    void dispatch(fetchConversations());
  }, [dispatch]);

  const visible = items.filter(
    (c) =>
      filter === "all" ||
      (filter === "closed" ? c.status === "closed" : c.status !== "closed"),
  );

  return (
    <aside className="flex min-h-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex gap-1 border-b border-slate-200 p-2">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={filter === option.value}
            onClick={() => setFilter(option.value)}
            className={`rounded-md px-3 py-1 text-sm ${
              filter === option.value
                ? "bg-indigo-100 font-medium text-indigo-700"
                : "text-slate-600"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="p-3 text-sm text-red-600">
          {error}{" "}
          <button
            type="button"
            className="underline"
            onClick={() => void dispatch(fetchConversations())}
          >
            Retry
          </button>
        </p>
      )}

      {visible.length === 0 ? (
        <p className="p-4 text-sm text-slate-500">
          {loading ? "Loading…" : "No conversations here yet."}
        </p>
      ) : (
        <ul className="flex-1 overflow-y-auto">
          {visible.map((conversation) => (
            <li key={conversation.id}>
              <button
                type="button"
                aria-current={selectedId === conversation.id}
                onClick={() =>
                  void dispatch(selectConversation(conversation.id))
                }
                className={`flex w-full flex-col gap-1 border-b border-slate-100 px-4 py-3 text-left ${
                  selectedId === conversation.id
                    ? "bg-indigo-50"
                    : "hover:bg-slate-50"
                }`}
              >
                <span className="flex items-center justify-between">
                  <span className="text-sm font-medium">
                    {customerLabel(conversation)}
                  </span>
                  <span className="flex items-center gap-2 text-xs text-slate-500">
                    {unread[conversation.id] ? (
                      <span
                        aria-label={`${unread[conversation.id]} unread`}
                        className="rounded-full bg-indigo-600 px-2 py-0.5 text-white"
                      >
                        {unread[conversation.id]}
                      </span>
                    ) : null}
                    {formatTime(conversation.createdAt)}
                  </span>
                </span>
                <span className="text-xs text-slate-500">
                  {conversation.status} ·{" "}
                  {conversation.assignedAgentId === myId
                    ? "Yours"
                    : conversation.assignedAgentId
                      ? "Assigned"
                      : "Unassigned"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
