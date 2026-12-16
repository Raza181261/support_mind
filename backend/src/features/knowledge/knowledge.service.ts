import { AppError } from '../../shared/errors/AppError';
import { requireTenantId } from '../../shared/utils/tenant';
import type { AccessTokenPayload } from '../auth/auth.types';
import { getEmbedder } from './embedder';
import { markSourceFailed } from './ingestion.repository';
import { enqueueIngestion } from './knowledge.queue';
import * as repo from './knowledge.repository';
import { cleanFilename, detectKind, MIME_BY_KIND } from './parsers';

export type KnowledgeSource = {
  id: string;
  title: string;
  filename: string;
  status: repo.SourceStatus;
  chunkCount: number;
  sizeBytes: number | null;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function toSource(row: repo.SourceRecord): KnowledgeSource {
  return {
    id: row.id,
    title: row.title,
    filename: row.filename ?? row.title,
    status: row.status,
    chunkCount: row.chunk_count,
    sizeBytes: row.size_bytes,
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// If Kafka is down we say so honestly, instead of leaving the source "pending" forever
async function queueOrFail(sourceId: string, tenantId: string): Promise<void> {
  try {
    await enqueueIngestion(sourceId, tenantId);
  } catch (error) {
    console.error('[knowledge] could not queue the source:', error);
    await markSourceFailed(sourceId, 'Could not start processing. Use Re-index to try again.');
    throw new AppError(503, 'Could not start processing right now. Please try again.');
  }
}

export async function uploadSource(
  auth: AccessTokenPayload,
  file: { originalname: string; buffer: Buffer } | undefined
): Promise<KnowledgeSource> {
  const tenantId = requireTenantId(auth);
  if (!file) throw new AppError(400, 'No file received. Send it in a form field named "file".');
  if (file.buffer.length === 0) throw new AppError(400, 'The file is empty.');

  const filename = cleanFilename(file.originalname);
  const kind = detectKind(filename, file.buffer);
  const row = await repo.createSource(
    tenantId,
    { filename, mimeType: MIME_BY_KIND[kind], sizeBytes: file.buffer.length },
    file.buffer
  );

  await queueOrFail(row.id, tenantId);
  return toSource(row);
}

export async function listSources(auth: AccessTokenPayload): Promise<KnowledgeSource[]> {
  const rows = await repo.listSources(requireTenantId(auth));
  return rows.map(toSource);
}

export async function deleteSource(auth: AccessTokenPayload, id: string): Promise<void> {
  const deleted = await repo.deleteSource(id, requireTenantId(auth));
  if (!deleted) throw new AppError(404, 'Source not found');
}

export async function reindexSource(auth: AccessTokenPayload, id: string): Promise<KnowledgeSource> {
  const tenantId = requireTenantId(auth);

  const reset = await repo.resetForReindex(id, tenantId);
  if (!reset) {
    const existing = await repo.findSource(id, tenantId);
    if (!existing) throw new AppError(404, 'Source not found');
    throw new AppError(409, 'This source is already being processed.');
  }

  await queueOrFail(reset.id, tenantId);
  return toSource(reset);
}

export async function searchKnowledge(auth: AccessTokenPayload, query: string, limit: number) {
  const tenantId = requireTenantId(auth);

  let vector: number[];
  try {
    [vector] = await getEmbedder()([query]);
  } catch (error) {
    console.error('[knowledge] could not embed the search query:', error);
    throw new AppError(502, 'The embedding service is unavailable. Try again later.');
  }

  const rows = await repo.searchChunks(tenantId, vector, limit);
  return rows.map((row) => ({
    chunkId: row.chunk_id,
    sourceId: row.source_id,
    title: row.title,
    content: row.content,
    score: Number(row.score),
  }));
}