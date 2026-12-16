import { describe, it, expect } from 'vitest';
import { CHUNK_SIZE, splitIntoChunks } from './chunker';

const words = (count: number) => Array.from({ length: count }, (_, i) => `word${i}`).join(' ');

describe('splitIntoChunks (unit)', () => {
  it('keeps a short text as one chunk', async () => {
    expect(await splitIntoChunks('A short sentence.')).toEqual(['A short sentence.']);
  });

  it('splits a long text into chunks that fit the size limit', async () => {
    const chunks = await splitIntoChunks(words(600));

    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((chunk) => chunk.length <= CHUNK_SIZE)).toBe(true);
    expect(chunks[0]).toContain('word0');
    expect(chunks[chunks.length - 1]).toContain('word599');
  });

  it('repeats a little text at the start of the next chunk (overlap)', async () => {
    const chunks = await splitIntoChunks(words(600));

    const lastWordOfFirst = chunks[0].split(' ').pop()!;
    expect(chunks[1]).toMatch(new RegExp(`\\b${lastWordOfFirst}\\b`));
  });
});