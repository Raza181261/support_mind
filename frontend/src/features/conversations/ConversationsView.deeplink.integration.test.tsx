import { describe, it, expect, afterEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import { joinConversation } from '@/lib/socket';
import { conversation, message, signedInAdmin } from '../../../tests/fixtures';
import { mockFetch } from '../../../tests/mockFetch';
import { renderWithStore } from '../../../tests/renderWithStore';
import { ConversationsView } from './ConversationsView';

afterEach(() => {
  window.history.pushState({}, '', '/');
});

describe('ConversationsView link (integration)', () => {
  it('opens the conversation named in the address', async () => {
    window.history.pushState({}, '', '/dashboard?conversation=c1');
    mockFetch({
      'GET /api/conversations': { body: { conversations: [conversation('c1', 'aaaa1111-0000-4000-8000-000000000001')] } },
      'GET /api/conversations/c1/messages': { body: { messages: [message('m1', 'c1', 'customer', 'Where is my order?')] } },
    });

    renderWithStore(<ConversationsView />, signedInAdmin);

    const log = await screen.findByRole('log', { name: 'Chat history' });
    expect(await within(log).findByText('Where is my order?')).toBeInTheDocument();
    expect(joinConversation).toHaveBeenCalledWith('c1');
  });
});