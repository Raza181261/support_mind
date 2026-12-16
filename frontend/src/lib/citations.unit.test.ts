import { describe, it, expect } from 'vitest';
import { citationTitles } from './citations';

describe('citationTitles (unit)', () => {
  it('lists each source once, in order', () => {
    const citations = [
      { chunkId: 'c1', sourceId: 's1', title: 'returns.pdf', score: 0.8 },
      { chunkId: 'c2', sourceId: 's1', title: 'returns.pdf', score: 0.6 },
      { chunkId: 'c3', sourceId: 's2', title: 'shipping.txt', score: 0.5 },
    ];

    expect(citationTitles(citations)).toEqual(['returns.pdf', 'shipping.txt']);
  });

  it('ignores anything that is not a list of citations', () => {
    for (const value of [null, undefined, 'text', 42, {}, [null, 5, {}, { title: 7 }]]) {
      expect(citationTitles(value)).toEqual([]);
    }
  });
});