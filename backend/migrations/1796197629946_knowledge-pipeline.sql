-- Up Migration

-- Nothing uses these tables yet, so this is safe
TRUNCATE knowledge_chunks;
DROP INDEX idx_chunks_embedding;
ALTER TABLE knowledge_chunks DROP COLUMN embedding;
ALTER TABLE knowledge_chunks ADD COLUMN embedding vector(1024) NOT NULL;
-- ALTER TABLE knowledge_chunks ADD COLUMN embedding halfvec(2048) NOT NULL;
ALTER TABLE knowledge_chunks ADD COLUMN chunk_index INTEGER NOT NULL;
CREATE INDEX idx_chunks_embedding ON knowledge_chunks USING hnsw (embedding vector_cosine_ops);
-- CREATE INDEX idx_chunks_embedding ON knowledge_chunks USING hnsw (embedding halfvec_cosine_ops);
CREATE UNIQUE INDEX idx_chunks_source_index ON knowledge_chunks(source_id, chunk_index);

ALTER TABLE knowledge_sources
  ADD COLUMN filename    TEXT,
  ADD COLUMN mime_type   TEXT,
  ADD COLUMN size_bytes  INTEGER,
  ADD COLUMN chunk_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN error       TEXT,
  ADD COLUMN updated_at  TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TABLE source_files (
  source_id UUID PRIMARY KEY REFERENCES knowledge_sources(id) ON DELETE CASCADE,
  data      BYTEA NOT NULL
);

-- Down Migration

DROP TABLE source_files;
ALTER TABLE knowledge_sources
  DROP COLUMN updated_at, DROP COLUMN error, DROP COLUMN chunk_count,
  DROP COLUMN size_bytes, DROP COLUMN mime_type, DROP COLUMN filename;
TRUNCATE knowledge_chunks;
DROP INDEX idx_chunks_source_index;
DROP INDEX idx_chunks_embedding;
ALTER TABLE knowledge_chunks DROP COLUMN chunk_index;
ALTER TABLE knowledge_chunks DROP COLUMN embedding;
ALTER TABLE knowledge_chunks ADD COLUMN embedding vector(1536);
CREATE INDEX idx_chunks_embedding ON knowledge_chunks USING hnsw (embedding vector_cosine_ops);
