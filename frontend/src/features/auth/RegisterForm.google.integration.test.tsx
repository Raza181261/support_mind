import { describe, it, expect, vi, afterEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { navigate } from '@/lib/navigate';
import { mockFetch } from '../../../tests/mockFetch';
import { renderWithStore } from '../../../tests/renderWithStore';
import { RegisterForm } from './RegisterForm';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const SIGN_UP = 'Sign up with Google';
const offered = { 'GET /api/auth/providers': { body: { google: true } } };

afterEach(() => {
  window.history.pushState({}, '', '/');
});

describe('RegisterForm with Google (integration)', () => {
  it('hides the Google button when the server does not offer it', async () => {
    const fetchMock = mockFetch({ 'GET /api/auth/providers': { body: { google: false } } });
    renderWithStore(<RegisterForm />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(screen.queryByRole('button', { name: SIGN_UP })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create account' })).toBeInTheDocument();
  });

  it('needs the company name first, and then sends it along', async () => {
    const fetchMock = mockFetch({
      ...offered,
      'POST /api/auth/google/start': { body: { url: 'https://accounts.example/auth?x=1' } },
    });
    const user = userEvent.setup();
    renderWithStore(<RegisterForm />);
    const button = await screen.findByRole('button', { name: SIGN_UP });
    expect(button).toBeDisabled();

    await user.type(screen.getByLabelText('Company name'), '  Acme Inc  ');
    expect(button).toBeEnabled();
    await user.click(button);

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('https://accounts.example/auth?x=1'));
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(JSON.parse(post[1]!.body as string)).toEqual({ intent: 'register', companyName: 'Acme Inc' });
  });

  it('explains that an existing email must log in with its password first', async () => {
    window.history.pushState({}, '', '/register?error=email_in_use');
    mockFetch(offered);

    renderWithStore(<RegisterForm />);

    expect(await screen.findByRole('alert')).toHaveTextContent('An account with this email already exists');
  });
});