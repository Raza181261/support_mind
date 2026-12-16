import { describe, it, expect, vi, afterEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { navigate } from '@/lib/navigate';
import { mockFetch } from '../../../tests/mockFetch';
import { renderWithStore } from '../../../tests/renderWithStore';
import { LoginForm } from './LoginForm';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const GOOGLE = 'Continue with Google';
const offered = { 'GET /api/auth/providers': { body: { google: true } } };
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

afterEach(() => {
  window.history.pushState({}, '', '/');
});

describe('LoginForm with Google (integration)', () => {
  it('hides the Google button when the server does not offer it, or cannot be asked', async () => {
    const fetchMock = mockFetch({ 'GET /api/auth/providers': { body: { google: false } } });
    const first = renderWithStore(<LoginForm />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await settle();
    expect(screen.queryByRole('button', { name: GOOGLE })).not.toBeInTheDocument();
    first.unmount();

    mockFetch({ 'GET /api/auth/providers': { status: 503, body: { message: 'down' } } });
    renderWithStore(<LoginForm />);
    await settle();
    expect(screen.queryByRole('button', { name: GOOGLE })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument(); // the password form still works
  });

  it('asks the server for Google’s address and goes there', async () => {
    const fetchMock = mockFetch({
      ...offered,
      'POST /api/auth/google/start': { body: { url: 'https://accounts.example/auth?x=1' } },
    });
    const user = userEvent.setup();
    renderWithStore(<LoginForm />);

    await user.click(await screen.findByRole('button', { name: GOOGLE }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('https://accounts.example/auth?x=1'));
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(JSON.parse(post[1]!.body as string)).toEqual({ intent: 'login' });
    expect(post[1]!.headers).not.toHaveProperty('Authorization');
  });

  it('shows why Google could not be started, and lets the person try again', async () => {
    mockFetch({
      ...offered,
      'POST /api/auth/google/start': { status: 503, body: { message: 'Google login is temporarily unavailable.' } },
    });
    const user = userEvent.setup();
    renderWithStore(<LoginForm />);

    await user.click(await screen.findByRole('button', { name: GOOGLE }));

    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
    expect(navigate).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('button', { name: GOOGLE })).toBeEnabled());
  });

  it('shows a readable message for a problem coming back from Google, and clears the address', async () => {
    window.history.pushState({}, '', '/login?error=not_linked');
    mockFetch(offered);

    renderWithStore(<LoginForm />);

    expect(await screen.findByRole('alert')).toHaveTextContent('No SupportMind account is connected to this Google account');
    expect(window.location.search).toBe('');
  });
});