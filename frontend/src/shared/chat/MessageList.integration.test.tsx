import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { message } from '../../../tests/fixtures';
import { MessageList } from './MessageList';

const source = (title: string, chunkId: string) => ({ chunkId, sourceId: 's1', title, score: 0.8 });

describe('MessageList sources (integration)', () => {
  it('shows each source of an AI answer once', () => {
    const answer = {
      ...message('m1', 'c1', 'ai', 'Within 14 days.'),
      citations: [source('returns.pdf', 'k1'), source('returns.pdf', 'k2'), source('shipping.txt', 'k3')],
    };

    render(<MessageList messages={[answer]} viewer="customer" />);

    expect(screen.getByText('Source: returns.pdf, shipping.txt')).toBeInTheDocument();
    expect(screen.getByText(/AI ·/)).toBeInTheDocument();
  });

  it('shows no source for AI messages without citations, or for people', () => {
    const handover = message('m1', 'c1', 'ai', 'I am connecting you with a support agent.');
    const human = { ...message('m2', 'c1', 'agent', 'Let me check.'), citations: [source('secret.pdf', 'k1')] };

    render(<MessageList messages={[handover, human]} viewer="customer" />);

    expect(screen.queryByText(/Source:/)).not.toBeInTheDocument();
  });
});