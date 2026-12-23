import { splitIntoChunks } from './chunker';
import { EmbeddingError, getEmbedder, type Embedder } from './embedder';
import * as repo from './ingestion.repository';
import { extractText, kindFromMime, ParseError } from './parsers';
import { env } from '../../config/env';

// const BATCH_SIZE = 32; // texts per embedding request
const BATCH_SIZE = env.embeddingBatchSize;
export const MAX_CHUNKS_PER_SOURCE = 3000;

export type IngestionOptions = {
  embed?: Embedder;
  maxAttempts?: number;
  retryDelayMs?: number;
  maxChunks?: number;
  onProgress?: () => Promise<void>; // called after every batch (the worker uses it to stay "alive" for Kafka)
};
export type IngestionResult = 'ready' | 'failed' | 'skipped';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Temporary problems are retried with growing waits (1s, 2s, 4s ...). Permanent ones are not.
async function embedWithRetry(embed: Embedder, texts: string[], maxAttempts: number, delayMs: number) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await embed(texts);
    } catch (error) {
      const retryable = error instanceof EmbeddingError ? error.retryable : true;
      if (!retryable || attempt >= maxAttempts) throw error;
      await sleep(delayMs * 2 ** (attempt - 1));
    }
  }
}

// Only messages we wrote ourselves are shown to the admin. Anything else gets a generic text.
function failureMessage(error: unknown): string {
  if (error instanceof ParseError || error instanceof EmbeddingError) return error.message;
  console.error('[ingestion] unexpected error:', error);
  return 'Processing failed unexpectedly. Try re-indexing.';
}

export async function processSource(
  sourceId: string,
  options: IngestionOptions = {}
): Promise<IngestionResult> {
  const {
    embed = getEmbedder(),
    maxAttempts = 5,
    retryDelayMs = 3000,
    maxChunks = MAX_CHUNKS_PER_SOURCE,
    onProgress,
  } = options;

  const source = await repo.claimSource(sourceId);
  if (!source) return 'skipped';

  try {
    const file = await repo.loadFile(source.id);
    if (!file) throw new ParseError('The uploaded file is missing. Please upload it again.');

    const text = await extractText(kindFromMime(source.mime_type), file);
    const pieces = await splitIntoChunks(text);
    if (pieces.length > maxChunks) {
      throw new ParseError('This document is too large to index. Split it into smaller files.');
    }

    const chunks: repo.ChunkToStore[] = [];
    for (let start = 0; start < pieces.length; start += BATCH_SIZE) {
      const batch = pieces.slice(start, start + BATCH_SIZE);
      const vectors = await embedWithRetry(embed, batch, maxAttempts, retryDelayMs);
      batch.forEach((content, i) => chunks.push({ content, embedding: vectors[i] }));
      await onProgress?.();
    }

    return (await repo.replaceChunks(source.id, source.tenant_id, chunks)) ? 'ready' : 'skipped';
  } catch (error) {
    await repo.markSourceFailed(source.id, failureMessage(error));
    return 'failed';
  }
}