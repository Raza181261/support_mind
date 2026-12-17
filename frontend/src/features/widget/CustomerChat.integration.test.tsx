import { describe, it, expect } from 'vitest';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { joinConversation } from '@/lib/socket';
import { conversation, fakeJwt, message } from '../../../tests/fixtures';
import { mockFetch } from '../../../tests/mockFetch';
import { renderWithStore } from '../../../tests/renderWithStore';
import { CustomerChat } from './CustomerChat';
import { conversationUpdated, messageReceived, typingChanged } from './widgetSlice';

const KEY = 'key123';
const STORAGE_KEY = `supportmind:guest:${KEY}`;
const WELCOME = /Send us a message/;

type Routes = Parameters<typeof mockFetch>[0];

const requestsOf = (fetchMock: ReturnType<typeof mockFetch>) =>
  fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${new URL(String(url)).pathname}`);

// A visitor who already chatted before: a saved guest token and an open conversation
function renderReturningVisitor(extraRoutes: Routes = {}) {
  localStorage.setItem(STORAGE_KEY, fakeJwt(3600));
  const fetchMock = mockFetch({
    'GET /api/conversations': { body: { conversations: [conversation('c1', 'guest-1')] } },
    'GET /api/conversations/c1/messages': {
      body: {
        messages: [
          message('m1', 'c1', 'customer', 'Hello'),
          message('m2', 'c1', 'agent', 'Hi, how can I help?'),
        ],
      },
    },
    ...extraRoutes,
  });
  const view = renderWithStore(<CustomerChat widgetKey={KEY} />);
  return { fetchMock, user: userEvent.setup(), ...view };
}

describe('CustomerChat (integration)', () => {
  it('shows a welcome message and creates nothing until the visitor writes', async () => {
    const fetchMock = mockFetch({});
    renderWithStore(<CustomerChat widgetKey={KEY} />);

    expect(await screen.findByText(WELCOME)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('creates the guest session, the conversation and the message in that order', async () => {
    const token = fakeJwt(86400);
    const fetchMock = mockFetch({
      'POST /api/widget/session': { status: 201, body: { user: { id: 'guest-1' }, accessToken: token } },
      'POST /api/conversations': { status: 201, body: { conversation: conversation('c1', 'guest-1') } },
      'POST /api/conversations/c1/messages': {
        status: 201,
        body: { message: message('m1', 'c1', 'customer', 'Where is my order?') },
      },
    });
    const user = userEvent.setup();
    const { store } = renderWithStore(<CustomerChat widgetKey={KEY} />);

    await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'Where is my order?');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    const log = await screen.findByRole('log', { name: 'Chat history' });
    expect(await within(log).findByText('Where is my order?')).toBeInTheDocument();
    expect(requestsOf(fetchMock)).toEqual([
      'POST /api/widget/session',
      'POST /api/conversations',
      'POST /api/conversations/c1/messages',
    ]);
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({ widgetKey: KEY });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(token);
    expect(joinConversation).toHaveBeenCalledWith('c1');
    expect(store.getState().widget).toMatchObject({ hasSession: true, conversationId: 'c1' });
  });

  it('brings a returning visitor back to their open conversation', async () => {
    let sentWith: string | undefined;
    const { fetchMock } = renderReturningVisitor({
      'GET /api/conversations': ({ headers }) => {
        sentWith = headers.Authorization;
        return { body: { conversations: [conversation('c1', 'guest-1')] } };
      },
    });

    const log = await screen.findByRole('log', { name: 'Chat history' });

    expect(await within(log).findByText('Hello')).toBeInTheDocument();
    expect(within(log).getByText('Hi, how can I help?')).toBeInTheDocument();
    expect(within(log).getByText('You')).toBeInTheDocument();
    expect(within(log).getByText('Support')).toBeInTheDocument();
    expect(sentWith).toBe(`Bearer ${localStorage.getItem(STORAGE_KEY)}`);
    expect(screen.queryByText(WELCOME)).not.toBeInTheDocument();
    expect(requestsOf(fetchMock)).toEqual(['GET /api/conversations', 'GET /api/conversations/c1/messages']);
  });

  it('shows a live reply from support and the typing indicator', async () => {
    const { store } = renderReturningVisitor();
    const log = await screen.findByRole('log', { name: 'Chat history' });
    await within(log).findByText('Hello');

    act(() => {
      store.dispatch(messageReceived(message('m3', 'c1', 'agent', 'It ships tomorrow.')));
    });
    expect(within(log).getByText('It ships tomorrow.')).toBeInTheDocument();

    act(() => {
      store.dispatch(typingChanged(true));
    });
    expect(screen.getByText('Support is typing…')).toBeInTheDocument();

    act(() => {
      store.dispatch(typingChanged(false));
    });
    expect(screen.queryByText('Support is typing…')).not.toBeInTheDocument();
  });

  it('tells the visitor when support closes the chat, and starts a new one on the next message', async () => {
    const { store, user, fetchMock } = renderReturningVisitor({
      'POST /api/conversations': { status: 201, body: { conversation: conversation('c2', 'guest-1') } },
      'POST /api/conversations/c2/messages': {
        status: 201,
        body: { message: message('m9', 'c2', 'customer', 'A new question') },
      },
    });
    const log = await screen.findByRole('log', { name: 'Chat history' });
    await within(log).findByText('Hello');

    act(() => {
      store.dispatch(conversationUpdated({ id: 'c1', status: 'closed' }));
    });
    expect(
      screen.getByText('This conversation was closed. Send a message to start a new one.')
    ).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'A new question');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(await within(log).findByText('A new question')).toBeInTheDocument();
    expect(within(log).queryByText('Hello')).not.toBeInTheDocument();
    expect(screen.queryByText(/This conversation was closed/)).not.toBeInTheDocument();
    expect(requestsOf(fetchMock)).not.toContain('POST /api/widget/session'); // the identity is reused
  });

  it('forgets a saved identity the server no longer accepts', async () => {
    localStorage.setItem(STORAGE_KEY, fakeJwt(3600));
    mockFetch({
      'GET /api/conversations': { status: 401, body: { message: 'Invalid or expired token' } },
    });
    const { store } = renderWithStore(<CustomerChat widgetKey={KEY} />);

    expect(await screen.findByText(WELCOME)).toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(store.getState().widget.hasSession).toBe(false);
  });
});