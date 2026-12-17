'use client';

import { useEffect } from 'react';
import { useAppDispatch } from '@/store/hooks';
import { ChatPanel } from './ChatPanel';
import { Inbox } from './Inbox';
import { selectConversation } from './conversationsSlice';

export function ConversationsView() {
  const dispatch = useAppDispatch();

  // Used by the Tickets page: "Open conversation" links here with the conversation's id
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('conversation');
    if (id) void dispatch(selectConversation(id));
  }, [dispatch]);

  return (
    <div className="grid h-[calc(100dvh-4rem)] min-h-[32rem] grid-cols-1 grid-rows-[minmax(13rem,0.38fr)_minmax(19rem,0.62fr)] md:grid-cols-[20rem_minmax(0,1fr)] md:grid-rows-1 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <Inbox />
      <ChatPanel />
    </div>
  );
}