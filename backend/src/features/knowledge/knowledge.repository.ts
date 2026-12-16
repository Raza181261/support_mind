import { pool } from '../../config/db';
import { toVectorLiteral } from '../../shared/utils/vector';

export type SourceStatus = 'pending' | 'processing' | 'ready' | 'failed';

export type SourceRecord = {
  id: string;
  tenant_id: string;
  title: string;
  filename: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  status: SourceStatus;
  chunk_count: number;
  error: string | null;
  created_at: Date;
  updated_at: Date;
};

const COLUMNS =
  'id, tenant_id, title, filename, mime_type, size_bytes, status, chunk_count, error, created_at, updated_at';

// A source stuck in "pending" or "processing" this long is assumed dead and may be re-indexed
export const STUCK_AFTER_MINUTES = 10;

// The row and the file are saved together, or not at all
export async function createSource(
  tenantId: string,
  file: { filename: string; mimeType: string; sizeBytes: number },
  data: Buffer
): Promise<SourceRecord> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query<SourceRecord>(
      `INSERT INTO knowledge_sources (tenant_id, type, title, filename, mime_type, size_bytes)
       VALUES ($1, 'file', $2, $2, $3, $4) RETURNING ${COLUMNS}`,
      [tenantId, file.filename, file.mimeType, file.sizeBytes]
    );
    await client.query('INSERT INTO source_files (source_id, data) VALUES ($1, $2)', [
      result.rows[0].id,
      data,
    ]);
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function listSources(tenantId: string): Promise<SourceRecord[]> {
  const result = await pool.query<SourceRecord>(
    `SELECT ${COLUMNS} FROM knowledge_sources WHERE tenant_id = $1 ORDER BY created_at DESC`,
    [tenantId]
  );
  return result.rows;
}

export async function findSource(id: string, tenantId: string): Promise<SourceRecord | null> {
  const result = await pool.query<SourceRecord>(
    `SELECT ${COLUMNS} FROM knowledge_sources WHERE id = $1 AND tenant_id = $2`,
    [id, tenantId]
  );
  return result.rows[0] ?? null;
}

// The file and the chunks go too (ON DELETE CASCADE)
export async function deleteSource(id: string, tenantId: string): Promise<boolean> {
  const result = await pool.query('DELETE FROM knowledge_sources WHERE id = $1 AND tenant_id = $2', [
    id,
    tenantId,
  ]);
  return (result.rowCount ?? 0) > 0;
}

// Only finished sources (or ones stuck for a long time) can be queued again
export async function resetForReindex(id: string, tenantId: string): Promise<SourceRecord | null> {
  const result = await pool.query<SourceRecord>(
    `UPDATE knowledge_sources
     SET status = 'pending', error = NULL, updated_at = now()
     WHERE id = $1 AND tenant_id = $2
       AND (status IN ('ready', 'failed') OR updated_at < now() - make_interval(mins => $3::int))
     RETURNING ${COLUMNS}`,
    [id, tenantId, STUCK_AFTER_MINUTES]
  );
  return result.rows[0] ?? null;
}

export type ChunkMatch = {
  chunk_id: string;
  source_id: string;
  title: string;
  content: string;
  score: number;
};

// Closest chunks by meaning. The tenant filter is ALWAYS applied.
export async function searchChunks(
  tenantId: string,
  queryVector: number[],
  limit: number
): Promise<ChunkMatch[]> {
  const result = await pool.query<ChunkMatch>(
    `SELECT c.id AS chunk_id, c.source_id, s.title, c.content,
            1 - (c.embedding <=> $2::vector) AS score
     FROM knowledge_chunks c
     JOIN knowledge_sources s ON s.id = c.source_id
     WHERE c.tenant_id = $1
     ORDER BY c.embedding <=> $2::vector
     LIMIT $3`,
    [tenantId, toVectorLiteral(queryVector), limit]
  );
  return result.rows;
}