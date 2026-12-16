import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';

export const CHUNK_SIZE = 1000; // characters, roughly 250 words
export const CHUNK_OVERLAP = 150; // the start of each chunk repeats the end of the one before

// Tries to split on paragraphs first, then lines, then words, so chunks stay readable
export async function splitIntoChunks(text: string): Promise<string[]> {
  const splitter = new RecursiveCharacterTextSplitter({ chunkSize: CHUNK_SIZE, chunkOverlap: CHUNK_OVERLAP });
  const pieces = await splitter.splitText(text);
  return pieces.map((piece) => piece.trim()).filter((piece) => piece.length > 0);
}