import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { admin, signedInAdmin } from '../../../tests/fixtures';
import { mockFetch } from '../../../tests/mockFetch';
import { renderWithStore } from '../../../tests/renderWithStore';
import { AuthGate, GuestOnly } from './AuthGate';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const hasSession = { body: { user: admin, accessToken: 'fresh-token' } };
const noSession = { status: 401, body: { message: 'Refresh token missing' } };

describe('AuthGate (integration)', () => {
  it('restores the session from the refresh cookie and then shows the page', async () => {
    mockFetch({ 'POST /api/auth/refresh': hasSession });
    const { store } = renderWithStore(
      <AuthGate>
        <p>Secret page</p>
      </AuthGate>
    );

    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(await screen.findByText('Secret page')).toBeInTheDocument();
    expect(store.getState().auth.user).toEqual(admin);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('sends visitors without a session to the login page and hides the content', async () => {
    mockFetch({ 'POST /api/auth/refresh': noSession });
    renderWithStore(
      <AuthGate>
        <p>Secret page</p>
      </AuthGate>
    );

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'));
    expect(screen.queryByText('Secret page')).not.toBeInTheDocument();
  });

  it('does not ask the server again when the user is already known', () => {
    const fetchMock = mockFetch({});
    renderWithStore(
      <AuthGate>
        <p>Secret page</p>
      </AuthGate>,
      signedInAdmin
    );

    expect(screen.getByText('Secret page')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('GuestOnly (integration)', () => {
  it('sends a logged-in user away from the login page to the dashboard', async () => {
    mockFetch({ 'POST /api/auth/refresh': hasSession });
    renderWithStore(
      <GuestOnly>
        <p>Login form</p>
      </GuestOnly>
    );

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard'));
    expect(screen.queryByText('Login form')).not.toBeInTheDocument();
  });

  it('shows the form when nobody is logged in', async () => {
    mockFetch({ 'POST /api/auth/refresh': noSession });
    renderWithStore(
      <GuestOnly>
        <p>Login form</p>
      </GuestOnly>
    );

    expect(await screen.findByText('Login form')).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });
});