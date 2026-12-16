import { pool } from '../../config/db';
import { toVectorLiteral } from '../../shared/utils/vector';

export type ClaimedSource = { id: string; tenant_id: string; mime_type: string | null };
export type ChunkToStore = { content: string; embedding: number[] };

// "I am working on this one." Returns null when there is nothing to do: the source was deleted,
// or already finished (a duplicate Kafka message). A source stuck in "processing" after a crash
// can be claimed again.
export async function claimSource(id: string): Promise<ClaimedSource | null> {
  const result = await pool.query<ClaimedSource>(
    `UPDATE knowledge_sources SET status = 'processing', error = NULL, updated_at = now()
     WHERE id = $1 AND status IN ('pending', 'processing')
     RETURNING id, tenant_id, mime_type`,
    [id]
  );
  return result.rows[0] ?? null;
}

export async function loadFile(sourceId: string): Promise<Buffer | null> {
  const result = await pool.query<{ data: Buffer }>('SELECT data FROM source_files WHERE source_id = $1', [
    sourceId,
  ]);
  return result.rows[0]?.data ?? null;
}

export async function markSourceFailed(id: string, message: string): Promise<void> {
  await pool.query(
    `UPDATE knowledge_sources SET status = 'failed', error = $2, updated_at = now()
     WHERE id = $1 AND status IN ('pending', 'processing')`,
    [id, message]
  );
}

const INSERT_BATCH = 200;

// Swaps the old chunks for the new ones and marks the source "ready", all in ONE transaction.
// Returns false (and changes nothing) if the source was deleted or re-queued meanwhile.
export async function replaceChunks(
  sourceId: string,
  tenantId: string,
  chunks: ChunkToStore[]
): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // This also locks the row, so a delete waits until we have finished
    const done = await client.query(
      `UPDATE knowledge_sources
       SET status = 'ready', chunk_count = $2, error = NULL, updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [sourceId, chunks.length]
    );
    if (done.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }

    await client.query('DELETE FROM knowledge_chunks WHERE source_id = $1', [sourceId]);

    for (let start = 0; start < chunks.length; start += INSERT_BATCH) {
      const slice = chunks.slice(start, start + INSERT_BATCH);
      await client.query(
        `INSERT INTO knowledge_chunks (source_id, tenant_id, chunk_index, content, embedding)
         SELECT $1::uuid, $2::uuid, t.idx, t.content, t.embedding::vector
         FROM unnest($3::int[], $4::text[], $5::text[]) AS t(idx, content, embedding)`,
        [
          sourceId,
          tenantId,
          slice.map((_, i) => start + i),
          slice.map((chunk) => chunk.content),
          slice.map((chunk) => toVectorLiteral(chunk.embedding)),
        ]
      );
    }

    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}