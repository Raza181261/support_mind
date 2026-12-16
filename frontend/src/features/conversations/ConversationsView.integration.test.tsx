import { describe, it, expect } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { joinConversation } from '@/lib/socket';
import { admin, conversation, message, signedInAdmin } from '../../../tests/fixtures';
import { mockFetch } from '../../../tests/mockFetch';
import { renderWithStore } from '../../../tests/renderWithStore';
import { ConversationsView } from './ConversationsView';
import { messageReceived, typingChanged } from './conversationsSlice';

const C1 = conversation('c1', 'aaaa1111-0000-4000-8000-000000000001');
const C2 = conversation('c2', 'bbbb2222-0000-4000-8000-000000000002');
const C3 = conversation('c3', 'cccc3333-0000-4000-8000-000000000003', { status: 'closed' });

type Routes = Parameters<typeof mockFetch>[0];
type User = ReturnType<typeof userEvent.setup>;

function setup(extraRoutes: Routes = {}, conversations = [C1, C2]) {
  const fetchMock = mockFetch({
    'GET /api/conversations': { body: { conversations } },
    'GET /api/conversations/c1/messages': {
      body: { messages: [message('m1', 'c1', 'customer', 'Where is my order?')] },
    },
    'GET /api/conversations/c2/messages': { body: { messages: [] } },
    ...extraRoutes,
  });
  const view = renderWithStore(<ConversationsView />, signedInAdmin);
  return { fetchMock, user: userEvent.setup(), ...view };
}

// Clicks the first conversation and waits until its history is on screen
async function openFirstConversation(user: User) {
  await user.click(await screen.findByRole('button', { name: /Guest AAAA/ }));
  const log = await screen.findByRole('log', { name: 'Chat history' });
  await within(log).findByText('Where is my order?');
  return log;
}

describe('staff inbox and chat panel (integration)', () => {
  it('lists the open conversations of the company', async () => {
    setup();

    expect(await screen.findByText('Guest AAAA')).toBeInTheDocument();
    expect(screen.getByText('Guest BBBB')).toBeInTheDocument();
    expect(screen.getByText('Select a conversation to start')).toBeInTheDocument();
  });

  it('hides closed conversations until the Closed filter is chosen', async () => {
    const { user } = setup({}, [C1, C3]);
    expect(await screen.findByText('Guest AAAA')).toBeInTheDocument();
    expect(screen.queryByText('Guest CCCC')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Closed' }));
    expect(screen.getByText('Guest CCCC')).toBeInTheDocument();
    expect(screen.queryByText('Guest AAAA')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByText('Guest AAAA')).toBeInTheDocument();
    expect(screen.getByText('Guest CCCC')).toBeInTheDocument();
  });

  it('opens a conversation: joins its room and shows the history', async () => {
    const { user } = setup();

    await openFirstConversation(user);

    expect(joinConversation).toHaveBeenCalledWith('c1');
    expect(screen.queryByText('Select a conversation to start')).not.toBeInTheDocument();
  });

  it('sends a reply and shows it only once, even when the live copy arrives too', async () => {
    const reply = message('m2', 'c1', 'agent', 'We shipped it today.');
    const { user, store, fetchMock } = setup({
      'POST /api/conversations/c1/messages': { status: 201, body: { message: reply } },
    });
    const log = await openFirstConversation(user);

    const box = screen.getByRole('textbox', { name: 'Message' });
    await user.type(box, 'We shipped it today.');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(await within(log).findByText('We shipped it today.')).toBeInTheDocument();
    await waitFor(() => expect(box).toHaveValue(''));

    // the same message now also arrives through the live connection
    act(() => {
      store.dispatch(messageReceived(reply));
    });
    expect(within(log).getAllByText('We shipped it today.')).toHaveLength(1);

    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(JSON.parse(post[1]!.body as string)).toEqual({ content: 'We shipped it today.' });
  });

  it('shows live customer messages in the open chat and counts unread ones elsewhere', async () => {
    const { user, store } = setup();
    const log = await openFirstConversation(user);

    act(() => {
      store.dispatch(messageReceived(message('m5', 'c1', 'customer', 'Hello, anyone there?')));
      store.dispatch(messageReceived(message('m6', 'c2', 'customer', 'A different customer')));
    });

    expect(within(log).getByText('Hello, anyone there?')).toBeInTheDocument();
    expect(screen.getAllByLabelText(/unread/)).toHaveLength(1);
    expect(screen.getByLabelText('1 unread')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Guest BBBB/ }));
    await waitFor(() => expect(screen.queryByLabelText(/unread/)).not.toBeInTheDocument());
  });

  it('lets the agent take a conversation and close it', async () => {
    const assigned = { ...C1, assignedAgentId: admin.id };
    const closed = { ...assigned, status: 'closed' as const };
    const { user } = setup({
      'POST /api/conversations/c1/assign': { body: { conversation: assigned } },
      'POST /api/conversations/c1/close': { body: { conversation: closed } },
    });
    await openFirstConversation(user);

    await user.click(screen.getByRole('button', { name: 'Assign to me' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Assign to me' })).not.toBeInTheDocument()
    );
    expect(screen.getByRole('button', { name: /Guest AAAA/ })).toHaveTextContent('Yours');

    await user.click(screen.getByRole('button', { name: 'Close conversation' }));
    expect(await screen.findByText('This conversation is closed.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Message' })).not.toBeInTheDocument();
  });

  it('shows when the customer is typing', async () => {
    const { user, store } = setup();
    await openFirstConversation(user);
    expect(screen.queryByText('Customer is typing…')).not.toBeInTheDocument();

    act(() => {
      store.dispatch(typingChanged({ conversationId: 'c1', isTyping: true }));
    });
    expect(screen.getByText('Customer is typing…')).toBeInTheDocument();

    act(() => {
      store.dispatch(typingChanged({ conversationId: 'c1', isTyping: false }));
    });
    expect(screen.queryByText('Customer is typing…')).not.toBeInTheDocument();
  });
});