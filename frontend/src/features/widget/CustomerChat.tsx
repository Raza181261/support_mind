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
    <main className="mx-auto flex h-screen max-w-md flex-col border-x border-slate-200 bg-white">
      <header className="bg-indigo-600 px-4 py-3 text-white">
        <h1 className="font-semibold">Support chat</h1>
        <p className="text-xs opacity-80">We usually reply within a few minutes</p>
      </header>

      {status === 'loading' ? (
        <p className="p-4 text-sm text-slate-500">Loading…</p>
      ) : (
        <>
          {messages.length === 0 && !closed && (
            <p className="p-4 text-sm text-slate-500">
              Hi! Send us a message and a support agent will reply here.
            </p>
          )}
          <MessageList messages={messages} viewer="customer" />
          {agentTyping && <p className="px-4 pb-1 text-xs text-slate-500">Support is typing…</p>}
          {assistantWorking && <p className="px-4 pb-1 text-xs text-slate-500">Assistant is replying…</p>}
          {closed && (
            <p className="bg-amber-50 px-4 py-2 text-sm text-amber-800">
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