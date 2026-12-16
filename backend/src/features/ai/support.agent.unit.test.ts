import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { AiSettings, Passage } from './ai.types';
import { createSupportAgent } from './support.agent';

const settings: AiSettings = { enabled: true, minConfidence: 0.6, minMatchScore: 0.25, maxPassages: 4 };
const passages: Passage[] = [
  { chunkId: 'c1', sourceId: 's1', title: 'returns.pdf', content: 'Items may be returned within 14 days of delivery.', score: 0.8 },
];
const modelAnswer = JSON.stringify({
  intent: 'question', answer: 'You can return items within 14 days of delivery.', used_passages: [1],
  confidence: 0.9, escalate: false, summary: 'Asks about the return window', priority: 'low',
});
const input = {
  tenantId: 't1',
  question: 'How long do I have to return an item?',
  history: [
    { role: 'customer' as const, content: 'Hi' },
    { role: 'assistant' as const, content: 'Hello! How can I help?' },
  ],
  settings,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('support agent (unit)', () => {
  it('retrieves, asks the model once with a numbered prompt, and answers with a citation', async () => {
    const retrieve = vi.fn().mockResolvedValue(passages);
    const ask = vi.fn().mockResolvedValue(modelAnswer);

    const outcome = await createSupportAgent({ retrieve, ask }).run(input);

    expect(retrieve).toHaveBeenCalledWith('t1', 'How long do I have to return an item?', 4);
    expect(ask).toHaveBeenCalledTimes(1);
    const messages = ask.mock.calls[0][0];
    expect(String(messages[0].content)).toContain('DATA'); // passages are data, not instructions
    const prompt = String(messages[1].content);
    for (const part of ['[1] (returns.pdf)', 'Items may be returned within 14 days of delivery.', 'Customer: Hi', 'Assistant: Hello! How can I help?', 'How long do I have to return an item?']) {
      expect(prompt).toContain(part);
    }
    expect(outcome).toMatchObject({
      kind: 'answer',
      reply: 'You can return items within 14 days of delivery.',
      citations: [{ chunkId: 'c1', title: 'returns.pdf' }],
    });
  });

  it('hands over without asking the model when the company has no knowledge', async () => {
    const ask = vi.fn();

    const outcome = await createSupportAgent({ retrieve: vi.fn().mockResolvedValue([]), ask }).run(input);

    expect(outcome).toMatchObject({ kind: 'escalate', reason: 'no_knowledge' });
    expect(ask).not.toHaveBeenCalled();
  });

  it('hands over when retrieval fails', async () => {
    const ask = vi.fn();

    const outcome = await createSupportAgent({ retrieve: vi.fn().mockRejectedValue(new Error('embeddings down')), ask }).run(input);

    expect(outcome).toMatchObject({ kind: 'escalate', reason: 'ai_error' });
    expect(ask).not.toHaveBeenCalled();
  });

  it('hands over when the model call fails', async () => {
    const outcome = await createSupportAgent({
      retrieve: vi.fn().mockResolvedValue(passages),
      ask: vi.fn().mockRejectedValue(new Error('429')),
    }).run(input);

    expect(outcome).toMatchObject({ kind: 'escalate', reason: 'ai_error' });
  });

  it('hands over when the model answers with something unreadable', async () => {
    const outcome = await createSupportAgent({
      retrieve: vi.fn().mockResolvedValue(passages),
      ask: vi.fn().mockResolvedValue('Sorry, I cannot help with that.'),
    }).run(input);

    expect(outcome).toMatchObject({ kind: 'escalate', reason: 'ai_error' });
  });
});