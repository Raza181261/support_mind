'use client';

import { useEffect } from 'react';
import { clearGuestToken } from '@/lib/guestSession';
import { closeSocket, emitTyping, getSocket } from '@/lib/socket';
import { setAccessToken } from '@/lib/tokenStore';
import { MessageInput } from '@/shared/chat/MessageInput';
import { MessageList } from '@/shared/chat/MessageList';
import { useAppDispatch, useAppSelector, useAppStore } from '@/store/hooks';
import { registerGuestRealtime } from './guestRealtime';
import { restoreGuest, sendGuestMessage, sessionExpired } from './widgetSlice';

export function CustomerChat({ widgetKey }: { widgetKey: string }) {
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const { status, hasSession, conversationId, closed, messages, assistantWorking, agentTyping } = useAppSelector(
    (s) => s.widget,
  );

  useEffect(() => {
    void dispatch(restoreGuest(widgetKey));
  }, [dispatch, widgetKey]);

  // The live connection only exists once the visitor has an identity
  useEffect(() => {
    if (!hasSession) return;

    const socket = getSocket();
    const stop = registerGuestRealtime(
      socket,
      dispatch,
      () => store.getState().widget.conversationId,
      () => {
        clearGuestToken(widgetKey);
        setAccessToken(null);
        dispatch(sessionExpired());
      }
    );
    socket.connect();

    return () => {
      stop();
      closeSocket();
    };
  }, [hasSession, dispatch, store, widgetKey]);

  return (
    <main className="mx-auto flex h-[100dvh] w-full max-w-md flex-col overflow-hidden border-x border-slate-200 bg-white shadow-sm">
      <header className="flex shrink-0 items-center gap-3 bg-teal-800 px-4 py-3.5 text-white">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-teal-50 ring-1 ring-inset ring-white/15">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            className="size-5"
          >
            <path
              d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-5.5 4V16A2.5 2.5 0 0 1 4 13.5v-7Z"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.7"
            />
            <path
              d="M8 9h8M8 12.5h5"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.7"
            />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold tracking-wide">
            Support chat
          </h1>
          <p className="mt-0.5 truncate text-xs text-teal-100">
            We usually reply within a few minutes
          </p>
        </div>
        <span
          aria-hidden="true"
          className="flex size-2.5 shrink-0 rounded-full bg-emerald-300 ring-4 ring-emerald-300/15"
        />
      </header>

      {status === 'loading' ? (
        <div
          role="status"
          className="flex flex-1 items-center justify-center bg-slate-50 text-sm text-slate-500"
        >
          <span className="mr-2 size-2 animate-pulse rounded-full bg-teal-600" />
          Loading…
        </div>
      ) : (
        <>
          {messages.length === 0 && !closed && (
            <div className="shrink-0 px-4 pt-4 sm:px-5">
              <div className="flex items-start gap-3 rounded-2xl border border-teal-100 bg-teal-50 p-3.5 text-sm leading-6 text-slate-700 shadow-sm">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-teal-800 shadow-sm">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    className="size-4"
                  >
                    <path
                      d="M12 3.75a8.25 8.25 0 0 0-7.12 12.42L4 20l3.94-.88A8.25 8.25 0 1 0 12 3.75Z"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.6"
                    />
                    <path
                      d="M8.5 12h7M12 8.5v7"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeWidth="1.6"
                    />
                  </svg>
                </span>
                <p>
                  Hi! Send us a message and a support agent will reply here.
                </p>
              </div>
            </div>
          )}
          <MessageList messages={messages} viewer="customer" />
          {agentTyping && (
            <p
              role="status"
              className="flex shrink-0 items-center gap-2 px-5 pb-2 text-xs font-medium text-slate-500"
            >
              <span className="flex gap-0.5" aria-hidden="true">
                <span className="size-1 rounded-full bg-teal-600" />
                <span className="size-1 rounded-full bg-teal-600/70" />
                <span className="size-1 rounded-full bg-teal-600/40" />
              </span>
              Support is typing…
            </p>
          )}
          {assistantWorking && (
            <p
              role="status"
              className="flex shrink-0 items-center gap-2 px-5 pb-2 text-xs font-medium text-teal-700"
            >
              <span className="size-2 animate-pulse rounded-full bg-teal-600" />
              Assistant is replying…
            </p>
          )}
          {closed && (
            <p
              role="status"
              className="shrink-0 border-t border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-5 text-amber-900"
            >
              This conversation was closed. Send a message to start a new one.
            </p>
          )}
          <MessageInput
            onSend={async (text) => {
              await dispatch(sendGuestMessage({ widgetKey, content: text })).unwrap();
            }}
            onTyping={(isTyping) => {
              if (conversationId) emitTyping(conversationId, isTyping);
            }}
          />
        </>
      )}
    </main>
  );
}