-- Up Migration

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE knowledge_sources (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  title      TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','ready','failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE knowledge_chunks (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID NOT NULL REFERENCES knowledge_sources(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  content   TEXT NOT NULL,
  embedding vector(1536)
  -- embedding   halfvec(2048)
);

CREATE INDEX idx_sources_tenant ON knowledge_sources(tenant_id);
CREATE INDEX idx_chunks_tenant  ON knowledge_chunks(tenant_id);
CREATE INDEX idx_chunks_embedding ON knowledge_chunks USING hnsw (embedding vector_cosine_ops);
-- embedding halfvec_cosine_ops

-- Down Migration

DROP TABLE knowledge_chunks;
DROP TABLE knowledge_sources;