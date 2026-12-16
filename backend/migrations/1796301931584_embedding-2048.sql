-- Up Migration

-- Vectors from a different model cannot be compared, so the old chunks are removed
TRUNCATE knowledge_chunks;
UPDATE knowledge_sources
SET status = 'failed', chunk_count = 0, updated_at = now(),
    error = 'The embedding model changed. Use Re-index.'
WHERE status IN ('ready', 'processing', 'pending');

-- pgvector cannot put an HNSW index on more than 2000 dimensions, so there is no index:
-- a search scans one company's chunks exactly, which is fast for thousands of chunks
DROP INDEX idx_chunks_embedding;
ALTER TABLE knowledge_chunks DROP COLUMN embedding;
ALTER TABLE knowledge_chunks ADD COLUMN embedding vector(2048) NOT NULL;

-- Down Migration

TRUNCATE knowledge_chunks;
ALTER TABLE knowledge_chunks DROP COLUMN embedding;
ALTER TABLE knowledge_chunks ADD COLUMN embedding vector(1024) NOT NULL;
CREATE INDEX idx_chunks_embedding ON knowledge_chunks USING hnsw (embedding vector_cosine_ops);
