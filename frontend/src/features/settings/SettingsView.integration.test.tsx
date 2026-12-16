import { describe, it, expect } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { StaffUser } from '@/lib/types';
import { admin, signedInAdmin } from '../../../tests/fixtures';
import { mockFetch } from '../../../tests/mockFetch';
import { renderWithStore } from '../../../tests/renderWithStore';
import { SettingsView } from './SettingsView';

const staff = (id: string, email: string, role: StaffUser['role']): StaffUser => ({
  id,
  tenantId: 't1',
  email,
  role,
  createdAt: '2026-01-01T10:00:00.000Z',
});

const baseRoutes = {
  'GET /api/tenant': { body: { tenant: { widgetKey: 'abc123' } } },
  'GET /api/users': {
    body: {
      users: [staff(admin.id, 'admin@acme.com', 'admin'), staff('u-agent', 'agent@acme.com', 'agent')],
    },
  },
};

async function renderSettings() {
  const view = renderWithStore(<SettingsView />, signedInAdmin);
  await screen.findByTestId('widget-link'); // data has loaded
  return { ...view, user: userEvent.setup() };
}

describe('SettingsView (integration)', () => {
  it('shows the widget link, the embed code and the team', async () => {
    mockFetch(baseRoutes);
    await renderSettings();

    const expected = `${window.location.origin}/chat/abc123`;
    const link = screen.getByTestId('widget-link');
    expect(link).toHaveAttribute('href', expected);
    expect(link).toHaveTextContent(expected);
    expect(screen.getByText(/<iframe src="[^"]*\/chat\/abc123"/)).toBeInTheDocument();
    expect(screen.getByText(/admin@acme\.com/)).toBeInTheDocument();
    expect(screen.getByText(/agent@acme\.com/)).toBeInTheDocument();
  });

  it('adds a team member, shows them in the list and clears the form', async () => {
    const fetchMock = mockFetch({
      ...baseRoutes,
      'POST /api/users': { status: 201, body: { user: staff('u-new', 'new@acme.com', 'agent') } },
    });
    const { user } = await renderSettings();

    await user.type(screen.getByLabelText('Email'), 'new@acme.com');
    await user.type(screen.getByLabelText('Password'), 'Password123');
    await user.click(screen.getByRole('button', { name: 'Add team member' }));

    expect(await screen.findByText(/new@acme\.com/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveValue(''));
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(JSON.parse(post[1]!.body as string)).toEqual({
      email: 'new@acme.com',
      password: 'Password123',
      role: 'agent',
    });
  });

  it('shows the server error and leaves the team unchanged when adding fails', async () => {
    mockFetch({
      ...baseRoutes,
      'POST /api/users': { status: 409, body: { message: 'Email is already registered' } },
    });
    const { user } = await renderSettings();

    await user.type(screen.getByLabelText('Email'), 'agent@acme.com');
    await user.type(screen.getByLabelText('Password'), 'Password123');
    await user.click(screen.getByRole('button', { name: 'Add team member' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email is already registered');
    expect(screen.getAllByText(/agent@acme\.com/)).toHaveLength(1);
  });

  it('removes a team member, but never lets admins remove themselves', async () => {
    mockFetch({ ...baseRoutes, 'DELETE /api/users/u-agent': { status: 204 } });
    const { user } = await renderSettings();

    expect(screen.getByRole('button', { name: 'Remove admin@acme.com' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Remove agent@acme.com' }));

    await waitFor(() => expect(screen.queryByText(/agent@acme\.com/)).not.toBeInTheDocument());
    expect(screen.getByText(/admin@acme\.com/)).toBeInTheDocument();
  });
});