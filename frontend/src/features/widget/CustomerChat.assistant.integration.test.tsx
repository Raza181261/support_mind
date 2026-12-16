import { describe, it, expect } from 'vitest';
import { act, screen } from '@testing-library/react';
import { mockFetch } from '../../../tests/mockFetch';
import { renderWithStore } from '../../../tests/renderWithStore';
import { CustomerChat } from './CustomerChat';
import { assistantWorkingChanged, type WidgetState } from './widgetSlice';

const widget: WidgetState = {
  status: 'ready', hasSession: true, conversationId: 'c1', closed: false,
  messages: [], agentTyping: false, assistantWorking: true,
};

describe('CustomerChat assistant indicator (integration)', () => {
  it('shows that the assistant is replying, and hides it when it is done', async () => {
    mockFetch({});
    const { store } = renderWithStore(<CustomerChat widgetKey="key123" />, { widget });

    expect(await screen.findByText('Assistant is replying…')).toBeInTheDocument();

    act(() => {
      store.dispatch(assistantWorkingChanged(false));
    });
    expect(screen.queryByText('Assistant is replying…')).not.toBeInTheDocument();
  });

  it('shows nothing while the assistant is idle', async () => {
    mockFetch({});
    renderWithStore(<CustomerChat widgetKey="key123" />, { widget: { ...widget, assistantWorking: false } });

    await screen.findByRole('textbox', { name: 'Message' });
    expect(screen.queryByText('Assistant is replying…')).not.toBeInTheDocument();
  });
});