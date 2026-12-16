import { pool } from "../../config/db";

export type TenantRecord = {
  id: string;
  name: string;
  plan: string;
  widget_key: string;
};

export async function findTenantById(id: string): Promise<TenantRecord | null> {
  const result = await pool.query<TenantRecord>(
    "SELECT id, name, plan, widget_key FROM tenants WHERE id = $1",
    [id],
  );
  return result.rows[0] ?? null;
}
