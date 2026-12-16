import { pool } from "../../config/db";

export async function findTenantIdByWidgetKey(
  widgetKey: string,
): Promise<string | null> {
  const result = await pool.query<{ id: string }>(
    "SELECT id FROM tenants WHERE widget_key = $1",
    [widgetKey],
  );
  return result.rows[0]?.id ?? null;
}

export async function createGuestCustomer(
  tenantId: string,
  name: string | null,
): Promise<{ id: string }> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO users (tenant_id, name, role) VALUES ($1, $2, 'customer') RETURNING id`,
    [tenantId, name],
  );
  return result.rows[0];
}
