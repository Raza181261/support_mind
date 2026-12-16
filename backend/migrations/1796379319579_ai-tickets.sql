-- Up Migration

-- No code has created tickets so far, so the table is empty
DELETE FROM tickets;
ALTER TABLE tickets
  ADD COLUMN tenant_id  UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  ADD COLUMN reason     TEXT NOT NULL DEFAULT 'manual' CHECK (reason IN
    ('customer_requested','complaint','low_confidence','no_knowledge','ai_error','ai_busy','manual')),
  ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX idx_tickets_tenant_status ON tickets(tenant_id, status, created_at DESC);

-- At most ONE open ticket per conversation, enforced by the database itself
CREATE UNIQUE INDEX idx_tickets_one_open_per_conversation
  ON tickets(conversation_id) WHERE status IN ('open', 'assigned', 'in_progress');

-- Down Migration

DROP INDEX idx_tickets_one_open_per_conversation;
DROP INDEX idx_tickets_tenant_status;
ALTER TABLE tickets DROP COLUMN updated_at, DROP COLUMN reason, DROP COLUMN tenant_id;
