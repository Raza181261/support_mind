import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { pool } from "../../src/config/db";
import { truncateAllTables, closeDb } from "../helpers/db";

const vec = (index: number) =>
  "[" +
  Array.from({ length: 2048 }, (_, i) => (i === index ? 1 : 0)).join(",") +
  "]";

async function createTenant(name = "Acme") {
  const r = await pool.query(
    "INSERT INTO tenants (name) VALUES ($1) RETURNING id",
    [name],
  );
  return r.rows[0].id as string;
}

beforeEach(truncateAllTables);
afterAll(closeDb);

describe("database schema (integration)", () => {
  it("has all 9 application tables", async () => {
    const r = await pool.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
    );
    const names = r.rows.map((row) => row.table_name);
    for (const table of [
      "tenants",
      "users",
      "oauth_accounts",
      "conversations",
      "messages",
      "tickets",
      "feedback",
      "knowledge_sources",
      "knowledge_chunks",
    ]) {
      expect(names).toContain(table);
    }
  });

  it("rejects an invalid user role", async () => {
    const tenantId = await createTenant();
    await expect(
      pool.query(
        `INSERT INTO users (tenant_id, email, role) VALUES ($1, 'a@x.com', 'hacker')`,
        [tenantId],
      ),
    ).rejects.toThrow(/violates check constraint/);
  });

  it("rejects a duplicate email", async () => {
    const tenantId = await createTenant();
    const insert = `INSERT INTO users (tenant_id, email, role) VALUES ($1, 'same@x.com', 'agent')`;
    await pool.query(insert, [tenantId]);
    await expect(pool.query(insert, [tenantId])).rejects.toThrow(
      /duplicate key value/,
    );
  });

  it("deletes users and conversations when a tenant is deleted", async () => {
    const tenantId = await createTenant();
    await pool.query(
      `INSERT INTO users (tenant_id, email, role) VALUES ($1, 'b@x.com', 'admin')`,
      [tenantId],
    );
    await pool.query(`INSERT INTO conversations (tenant_id) VALUES ($1)`, [
      tenantId,
    ]);

    await pool.query("DELETE FROM tenants WHERE id = $1", [tenantId]);

    const users = await pool.query("SELECT count(*)::int AS n FROM users");
    const convs = await pool.query(
      "SELECT count(*)::int AS n FROM conversations",
    );
    expect(users.rows[0].n).toBe(0);
    expect(convs.rows[0].n).toBe(0);
  });

  it("finds the most similar chunk with pgvector, filtered by tenant", async () => {
    const tenantId = await createTenant();
    const src = await pool.query(
      `INSERT INTO knowledge_sources (tenant_id, type, title) VALUES ($1, 'faq', 'FAQ') RETURNING id`,
      [tenantId],
    );
    const sourceId = src.rows[0].id;
    const insert = `INSERT INTO knowledge_chunks (source_id, tenant_id, chunk_index, content, embedding) VALUES ($1, $2, $3, $4, $5)`;
    await pool.query(insert, [
      sourceId,
      tenantId,
      0,
      "Refund policy: 30 days",
      vec(0),
    ]);
    await pool.query(insert, [
      sourceId,
      tenantId,
      1,
      "Shipping takes 5 days",
      vec(1),
    ]);

    const r = await pool.query(
      `SELECT content FROM knowledge_chunks
       WHERE tenant_id = $1
       ORDER BY embedding <=> $2 LIMIT 1`,
      [tenantId, vec(0)],
    );
    expect(r.rows[0].content).toBe("Refund policy: 30 days");
  });
});
