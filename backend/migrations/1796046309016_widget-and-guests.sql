-- Up Migration

ALTER TABLE tenants
  ADD COLUMN widget_key TEXT NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', '') UNIQUE;

ALTER TABLE users ADD COLUMN name TEXT;
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ADD CONSTRAINT users_email_required_for_staff
  CHECK (role = 'customer' OR email IS NOT NULL);

CREATE INDEX idx_conversations_customer ON conversations(customer_id);
CREATE INDEX idx_conversations_status   ON conversations(tenant_id, status);
DROP INDEX idx_messages_conversation;
CREATE INDEX idx_messages_conv_created  ON messages(conversation_id, created_at);

-- Down Migration

DROP INDEX idx_messages_conv_created;
CREATE INDEX idx_messages_conversation ON messages(conversation_id);
DROP INDEX idx_conversations_status;
DROP INDEX idx_conversations_customer;
ALTER TABLE users DROP CONSTRAINT users_email_required_for_staff;
ALTER TABLE users DROP COLUMN name;
ALTER TABLE users ALTER COLUMN email SET NOT NULL;
ALTER TABLE tenants DROP COLUMN widget_key;
