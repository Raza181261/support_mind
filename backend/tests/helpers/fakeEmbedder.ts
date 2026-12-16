// import type { Embedder } from '../../src/features/knowledge/embedder';

// const DIMENSIONS = 2048;

// function hashWord(word: string): number {
//   let hash = 2166136261; // FNV-1a
//   for (let i = 0; i < word.length; i++) {
//     hash ^= word.charCodeAt(i);
//     hash = Math.imul(hash, 16777619);
//   }
//   return (hash >>> 0) % DIMENSIONS;
// }

// // Each word adds 1 to one slot; texts sharing words end up pointing the same way
// export function fakeVector(text: string): number[] {
//   const vector = new Array<number>(DIMENSIONS).fill(0);
//   for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) vector[hashWord(word)] += 1;

//   const length = Math.sqrt(vector.reduce((sum, x) => sum + x * x, 0));
//   if (length === 0) return vector.map((_, i) => (i === 0 ? 1 : 0));
//   return vector.map((x) => x / length);
// }

// export const fakeEmbedder: Embedder = async (texts) => texts.map(fakeVector);



// The fake embedder lives in src so the browser-test backend (EMBEDDING_PROVIDER=fake) can use it too
export { fakeEmbedder, fakeVector } from '../../src/features/knowledge/embedder.fake';