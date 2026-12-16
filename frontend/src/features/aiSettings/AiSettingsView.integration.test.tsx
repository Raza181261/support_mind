import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { User } from '@/lib/types';
import { signedInAdmin } from '../../../tests/fixtures';
import { mockFetch } from '../../../tests/mockFetch';
import { renderWithStore } from '../../../tests/renderWithStore';
import { AiSettingsView } from './AiSettingsView';

const SETTINGS = { enabled: true, minConfidence: 0.6, minMatchScore: 0.25, maxPassages: 4 };
const agent: User = { id: 'u-agent', tenantId: 't1', email: 'agent@acme.com', role: 'agent' };

type Routes = Parameters<typeof mockFetch>[0];

async function setup(routes: Routes = {}) {
  const fetchMock = mockFetch({ 'GET /api/ai/settings': { body: { settings: SETTINGS } }, ...routes });
  const view = renderWithStore(<AiSettingsView />, signedInAdmin);
  await screen.findByLabelText('Minimum match');
  return { fetchMock, user: userEvent.setup(), ...view };
}

const putOf = (fetchMock: ReturnType<typeof mockFetch>) =>
  fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');

async function typeInto(user: ReturnType<typeof userEvent.setup>, label: string, text: string) {
  const input = screen.getByLabelText(label);
  await user.clear(input);
  await user.type(input, text);
}

describe('AiSettingsView (integration)', () => {
  it('shows the current settings', async () => {
    await setup();

    expect(screen.getByLabelText('AI assistant is switched on')).toBeChecked();
    expect(screen.getByLabelText('Minimum match')).toHaveValue(0.25);
    expect(screen.getByLabelText('Minimum confidence')).toHaveValue(0.6);
    expect(screen.getByLabelText('Passages the AI reads')).toHaveValue(4);
  });

  it('saves the changes', async () => {
    const saved = { enabled: false, minConfidence: 0.6, minMatchScore: 0.4, maxPassages: 4 };
    const { user, fetchMock } = await setup({ 'PUT /api/ai/settings': { body: { settings: saved } } });

    await user.click(screen.getByLabelText('AI assistant is switched on'));
    await typeInto(user, 'Minimum match', '0.4');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    expect(JSON.parse(putOf(fetchMock)![1]!.body as string)).toEqual(saved);
  });

  it('explains invalid values without sending anything', async () => {
    const { user, fetchMock } = await setup();

    await typeInto(user, 'Minimum match', '1.5');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Minimum match must be a number from 0 to 1');

    await typeInto(user, 'Minimum match', '0.3');
    await typeInto(user, 'Passages the AI reads', '20');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('whole number from 1 to 8');

    expect(putOf(fetchMock)).toBeUndefined();
  });

  it('shows the server’s reason when saving fails', async () => {
    const { user } = await setup({ 'PUT /api/ai/settings': { status: 400, body: { message: 'Validation failed' } } });

    await user.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Validation failed');
    expect(screen.queryByText('Settings saved.')).not.toBeInTheDocument();
  });

  it('is for admins only, and asks the server for nothing otherwise', () => {
    const fetchMock = mockFetch({});
    renderWithStore(<AiSettingsView />, { auth: { status: 'authenticated', user: agent } });

    expect(screen.getByText('Only admins can change the AI settings.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});