import { describe, it, expect, vi } from 'vitest';
import { askModel, contentToText, LlmError } from './llm';

describe('contentToText (unit)', () => {
  it('reads plain text and lists of content parts', () => {
    expect(contentToText('hello')).toBe('hello');
    expect(contentToText([{ type: 'text', text: 'a' }, 'b', { type: 'image' }])).toBe('ab');
    expect(contentToText(42)).toBe('');
  });
});

describe('askModel (unit)', () => {
  it('returns the text of the reply', async () => {
    const model = { invoke: vi.fn().mockResolvedValue({ content: [{ type: 'text', text: '{"ok":true}' }] }) };

    expect(await askModel([], model)).toBe('{"ok":true}');
  });

  it('turns failures into a readable error without leaking details', async () => {
    const failWith = (status?: number) => ({
      invoke: vi.fn().mockRejectedValue(Object.assign(new Error('secret detail'), { status })),
    });

    await expect(askModel([], failWith(429))).rejects.toThrow(/busy/);
    await expect(askModel([], failWith(401))).rejects.toThrow(/API key/);
    const error = await askModel([], failWith()).catch((e) => e);
    expect(error).toBeInstanceOf(LlmError);
    expect(error.message).not.toContain('secret');
  });
});