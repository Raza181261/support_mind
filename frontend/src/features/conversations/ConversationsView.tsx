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
    <div className="grid h-[calc(100vh-3.5rem)] grid-cols-[20rem_1fr]">
      <Inbox />
      <ChatPanel />
    </div>
  );
}