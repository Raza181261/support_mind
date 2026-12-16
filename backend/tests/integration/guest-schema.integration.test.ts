import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { pool } from "../../src/config/db";
import { truncateAllTables, closeDb } from "../helpers/db";

async function createTenant(name: string) {
  const r = await pool.query(
    "INSERT INTO tenants (name) VALUES ($1) RETURNING id, widget_key",
    [name],
  );
  return r.rows[0] as { id: string; widget_key: string };
}

beforeEach(truncateAllTables);
afterAll(closeDb);

describe("guest and widget schema (integration)", () => {
  it("gives every tenant its own widget key", async () => {
    const a = await createTenant("Acme");
    const b = await createTenant("Globex");

    expect(a.widget_key).toMatch(/^[0-9a-f]{32}$/);
    expect(b.widget_key).toMatch(/^[0-9a-f]{32}$/);
    expect(a.widget_key).not.toBe(b.widget_key);
  });

  it("allows several guest customers without an email", async () => {
    const tenant = await createTenant("Acme");
    const insert = `INSERT INTO users (tenant_id, name, role) VALUES ($1, $2, 'customer')`;

    await pool.query(insert, [tenant.id, "Alice"]);
    await pool.query(insert, [tenant.id, "Bob"]);

    const r = await pool.query(
      "SELECT count(*)::int AS n FROM users WHERE email IS NULL",
    );
    expect(r.rows[0].n).toBe(2);
  });

  it("still requires an email for staff", async () => {
    const tenant = await createTenant("Acme");

    await expect(
      pool.query(`INSERT INTO users (tenant_id, role) VALUES ($1, 'agent')`, [
        tenant.id,
      ]),
    ).rejects.toThrow(/violates check constraint/);
  });
});
