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
    <aside className="flex min-h-0 flex-col border-r border-slate-200 bg-slate-50/70">
      <div className="border-b border-slate-200 bg-white px-4 pb-4 pt-5">
        <div className="mb-4">
          <h1 className="text-lg font-semibold tracking-tight text-slate-900">
            Inbox
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Customer conversations
          </p>
        </div>
        <div className="flex rounded-xl bg-slate-100 p-1">
          {FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filter === option.value}
              onClick={() => setFilter(option.value)}
              className={`flex-1 cursor-pointer rounded-lg px-2.5 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 ${
                filter === option.value
                  ? "bg-white text-teal-800 shadow-sm"
                  : "text-slate-600 hover:bg-slate-200 hover:text-slate-950"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mx-3 mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          <p>{error}</p>
          <button
            type="button"
            className="mt-2 cursor-pointer rounded font-semibold underline underline-offset-2 hover:text-red-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
            onClick={() => void dispatch(fetchConversations())}
          >
            Retry
          </button>
        </div>
      )}

      {visible.length === 0 ? (
        <p className="p-4 text-sm text-slate-500">
          {loading ? "Loading…" : "No conversations here yet."}
        </p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto p-2">
          {visible.map((conversation) => {
            const label = customerLabel(conversation);
            const isSelected = selectedId === conversation.id;
            const assignment = conversation.assignedAgentId
              ? conversation.assignedAgentId === myId
                ? "Yours"
                : "Assigned"
              : "Unassigned";
            const initials =
              label === "Guest" ? "G" : label.replace("Guest ", "").slice(0, 2);

            return (
              <li key={conversation.id}>
                <button
                  type="button"
                  aria-current={isSelected}
                  onClick={() =>
                    void dispatch(selectConversation(conversation.id))
                  }
                  className={`mb-1 flex w-full cursor-pointer items-start gap-3 rounded-xl border-l-4 px-3 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-inset ${
                    isSelected
                      ? "border-l-teal-600 bg-teal-50 shadow-sm"
                      : "border-l-transparent hover:bg-white hover:shadow-md"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex size-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      isSelected
                        ? "bg-teal-700 text-white"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {initials}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {label}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-slate-500">
                        {unread[conversation.id] ? (
                          <span
                            aria-label={`${unread[conversation.id]} unread`}
                            className="rounded-full bg-teal-700 px-1.5 py-0.5 text-[10px] font-semibold text-white"
                          >
                            {unread[conversation.id]}
                          </span>
                        ) : null}
                        {formatTime(conversation.createdAt)}
                      </span>
                    </span>
                    <span className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                          conversation.status === "escalated"
                            ? "bg-amber-100 text-amber-800"
                            : conversation.status === "closed"
                              ? "bg-slate-200 text-slate-700"
                              : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {conversation.status}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          assignment === "Unassigned"
                            ? "bg-slate-100 text-slate-600"
                            : "bg-sky-100 text-sky-800"
                        }`}
                      >
                        {assignment}
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
