import { describe, it, expect } from 'vitest';
import type { AiSettings, Decision, Passage } from './ai.types';
import { decideOutcome, MAX_REPLY_CHARS, parseDecision } from './decision';

const settings: AiSettings = { enabled: true, minConfidence: 0.6, minMatchScore: 0.25, maxPassages: 4 };
const passages: Passage[] = [
  { chunkId: 'c1', sourceId: 's1', title: 'returns.pdf', content: 'Items may be returned within 14 days.', score: 0.8 },
  { chunkId: 'c2', sourceId: 's2', title: 'shipping.txt', content: 'Shipping takes 3 days.', score: 0.3 },
];
const decision = (overrides: Partial<Decision> = {}): Decision => ({
  intent: 'question',
  answer: 'Within 14 days.',
  usedPassages: [1],
  confidence: 0.9,
  escalate: false,
  summary: 'Asks about returns',
  priority: 'low',
  ...overrides,
});
const decide = (d: Decision, s: AiSettings = settings) => decideOutcome(d, passages, s, 'Can I return items?');

describe('parseDecision (unit)', () => {
  it('reads a plain JSON answer', () => {
    const text = JSON.stringify({
      intent: 'question', answer: ' Within 14 days. ', used_passages: [1], confidence: 0.9,
      escalate: false, summary: 'Asks about returns', priority: 'low',
    });

    expect(parseDecision(text)).toEqual({
      intent: 'question', answer: 'Within 14 days.', usedPassages: [1], confidence: 0.9,
      escalate: false, summary: 'Asks about returns', priority: 'low',
    });
  });

  it('finds the JSON inside code fences or surrounding text, and fills in missing optional fields', () => {
    const text = 'Sure! Here you go:\n```json\n{"intent":"small_talk","answer":"Hello!","confidence":0.9}\n```';

    expect(parseDecision(text)).toMatchObject({
      intent: 'small_talk', answer: 'Hello!', usedPassages: [], escalate: false, priority: 'medium',
    });
  });

  it('returns null for anything unusable', () => {
    for (const text of ['', 'no json here', '{"intent":"question"}', '{"intent":"weird","confidence":0.5}', '{"intent":"question","confidence":2}', '{broken']) {
      expect(parseDecision(text), text).toBeNull();
    }
  });
});

describe('decideOutcome (unit)', () => {
  it('answers a covered question and cites the passages it used', () => {
    expect(decide(decision())).toEqual({
      kind: 'answer',
      reply: 'Within 14 days.',
      citations: [{ chunkId: 'c1', sourceId: 's1', title: 'returns.pdf', score: 0.8 }],
    });
  });

  it('ignores repeated and non-existent passage numbers', () => {
    const outcome = decide(decision({ usedPassages: [1, 1, 9, 0] }));

    expect(outcome.kind === 'answer' && outcome.citations).toHaveLength(1);
  });

  it('hands over when the answer cites no usable passage', () => {
    for (const usedPassages of [[], [9]]) {
      expect(decide(decision({ usedPassages }))).toMatchObject({ kind: 'escalate', reason: 'no_knowledge' });
    }
  });

  it('hands over when the best cited passage is not close enough to the question', () => {
    const outcome = decide(decision({ usedPassages: [2] }), { ...settings, minMatchScore: 0.5 });

    expect(outcome).toMatchObject({ kind: 'escalate', reason: 'no_knowledge' });
  });

  it('hands over when the model is unsure, or asks for a human itself', () => {
    expect(decide(decision({ confidence: 0.4 }))).toMatchObject({ kind: 'escalate', reason: 'low_confidence' });
    expect(decide(decision({ escalate: true }))).toMatchObject({ kind: 'escalate', reason: 'low_confidence' });
    expect(decide(decision({ answer: '' }))).toMatchObject({ kind: 'escalate', reason: 'low_confidence' });
  });

  it('hands over when the customer asks for a person', () => {
    const outcome = decide(decision({ intent: 'human_request' }));

    expect(outcome).toMatchObject({ kind: 'escalate', reason: 'customer_requested' });
    expect(outcome.kind === 'escalate' && outcome.reply).toMatch(/support agent/);
  });

  it('raises the priority of a complaint to at least high', () => {
    expect(decide(decision({ intent: 'complaint', priority: 'low' }))).toMatchObject({ reason: 'complaint', priority: 'high' });
    expect(decide(decision({ intent: 'complaint', priority: 'urgent' }))).toMatchObject({ priority: 'urgent' });
  });

  it('answers small talk without citations, but not an empty reply', () => {
    expect(decide(decision({ intent: 'small_talk', answer: 'Hello!', usedPassages: [] }))).toEqual({
      kind: 'answer', reply: 'Hello!', citations: [],
    });
    expect(decide(decision({ intent: 'small_talk', answer: '' }))).toMatchObject({ kind: 'escalate' });
  });

  it('cuts a very long answer', () => {
    const outcome = decide(decision({ answer: 'x'.repeat(5000) }));

    expect(outcome.kind === 'answer' && outcome.reply.length).toBe(MAX_REPLY_CHARS);
  });

  it('gives the agent the customer’s question when the model wrote no summary', () => {
    const outcome = decide(decision({ intent: 'human_request', summary: '' }));

    expect(outcome.kind === 'escalate' && outcome.summary).toBe('Customer asked: Can I return items?');
  });
});