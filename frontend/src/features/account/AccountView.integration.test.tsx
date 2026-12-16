import { describe, it, expect, afterEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { navigate } from '@/lib/navigate';
import { setAccessToken } from '@/lib/tokenStore';
import type { Account } from '@/lib/types';
import { signedInAdmin } from '../../../tests/fixtures';
import { mockFetch } from '../../../tests/mockFetch';
import { renderWithStore } from '../../../tests/renderWithStore';
import { AccountView } from './AccountView';

const ACCOUNT: Account = { email: 'admin@acme.com', role: 'admin', hasPassword: true, google: { linked: false } };
const LINKED: Account = { ...ACCOUNT, google: { linked: true } };

type Routes = Parameters<typeof mockFetch>[0];

function setup(account: Account = ACCOUNT, extra: Routes = {}, google = true) {
  const fetchMock = mockFetch({
    'GET /api/account': { body: { account } },
    'GET /api/auth/providers': { body: { google } },
    ...extra,
  });
  const view = renderWithStore(<AccountView />, signedInAdmin);
  return { fetchMock, user: userEvent.setup(), ...view };
}

afterEach(() => {
  window.history.pushState({}, '', '/');
});

describe('AccountView (integration)', () => {
  it('shows the email, role, password and Google status', async () => {
    setup();

    expect(await screen.findByText('admin@acme.com')).toBeInTheDocument();
    expect(screen.getByText('Set')).toBeInTheDocument();
    expect(screen.getByTestId('google-status')).toHaveTextContent('Not connected');
  });

  it('starts connecting Google with the person’s own login, and goes to Google', async () => {
    setAccessToken('my-token');
    const { fetchMock, user } = setup(ACCOUNT, {
      'POST /api/auth/google/link-start': { body: { url: 'https://accounts.example/auth?link=1' } },
    });

    await user.click(await screen.findByRole('button', { name: 'Connect Google' }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('https://accounts.example/auth?link=1'));
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect((post[1]!.headers as Record<string, string>).Authorization).toBe('Bearer my-token');
  });

  it('disconnects Google, but only after a confirmation', async () => {
    let connected = true;
    const { user, fetchMock } = setup(LINKED, {
      'GET /api/account': () => ({ body: { account: connected ? LINKED : ACCOUNT } }),
      'DELETE /api/account/google': () => {
        connected = false;
        return { status: 204 };
      },
    });
    await screen.findByText('Connected');

    await user.click(screen.getByRole('button', { name: 'Disconnect Google' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Disconnect Google' }));
    await user.click(screen.getByRole('button', { name: 'Confirm disconnect' }));

    await waitFor(() => expect(screen.getByTestId('google-status')).toHaveTextContent('Not connected'));
  });

  it('shows the reason when disconnecting is refused', async () => {
    const { user } = setup(LINKED, {
      'DELETE /api/account/google': { status: 409, body: { message: 'This account has no password.' } },
    });
    await screen.findByText('Connected');

    await user.click(screen.getByRole('button', { name: 'Disconnect Google' }));
    await user.click(screen.getByRole('button', { name: 'Confirm disconnect' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This account has no password.');
    expect(screen.getByTestId('google-status')).toHaveTextContent('Connected');
  });

  it('shows what happened when the person comes back from Google', async () => {
    window.history.pushState({}, '', '/dashboard/account?google=linked&error=already_linked');
    setup(LINKED);

    expect(await screen.findByRole('status')).toHaveTextContent('Google connected.');
    expect(screen.getByRole('alert')).toHaveTextContent('already connected to a different account');
    expect(window.location.search).toBe('');
  });

  it('offers no Connect button when Google is not set up on the server', async () => {
    setup(ACCOUNT, {}, false);

    expect(await screen.findByText('Google sign-in is not set up on this server.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect Google' })).not.toBeInTheDocument();
  });

  it('explains why a Google-only account cannot disconnect', async () => {
    setup({ email: 'owner@example.test', role: 'admin', hasPassword: false, google: { linked: true } });

    expect(await screen.findByText(/Google is your only way to sign in/)).toBeInTheDocument();
    expect(screen.getByText('Not set')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Disconnect Google' })).not.toBeInTheDocument();
  });
});