import { env } from '../../config/env';
import type { Embedder } from './embedder';

// A stand-in for a real embedding model, for automated tests only (EMBEDDING_PROVIDER=fake).
// Each word adds 1 to one slot, so texts that share words get similar vectors. No network, no cost.
function hashWord(word: string): number {
  let hash = 2166136261; // FNV-1a
  for (let i = 0; i < word.length; i++) {
    hash ^= word.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % env.embeddingDimensions;
}

export function fakeVector(text: string): number[] {
  const vector = new Array<number>(env.embeddingDimensions).fill(0);
  for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) vector[hashWord(word)] += 1;

  const length = Math.sqrt(vector.reduce((sum, x) => sum + x * x, 0));
  if (length === 0) return vector.map((_, i) => (i === 0 ? 1 : 0));
  return vector.map((x) => x / length);
}

export const fakeEmbedder: Embedder = async (texts) => texts.map(fakeVector);