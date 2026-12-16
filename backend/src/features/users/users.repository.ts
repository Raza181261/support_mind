import { pool } from "../../config/db";
import type { Role } from "../auth/auth.types";

export type StaffRow = {
  id: string;
  tenant_id: string;
  email: string;
  role: Role;
  created_at: Date;
};

const COLUMNS = "id, tenant_id, email, role, created_at";

export async function createStaffUser(
  tenantId: string,
  email: string,
  passwordHash: string,
  role: "agent" | "admin",
): Promise<StaffRow> {
  const result = await pool.query<StaffRow>(
    `INSERT INTO users (tenant_id, email, password_hash, role)
     VALUES ($1, $2, $3, $4) RETURNING ${COLUMNS}`,
    [tenantId, email, passwordHash, role],
  );
  return result.rows[0];
}

export async function listStaff(tenantId: string): Promise<StaffRow[]> {
  const result = await pool.query<StaffRow>(
    `SELECT ${COLUMNS} FROM users
     WHERE tenant_id = $1 AND role IN ('agent', 'admin')
     ORDER BY created_at`,
    [tenantId],
  );
  return result.rows;
}

// Returns false when nothing matched: wrong id, wrong company, or not a staff member.
export async function deleteStaffUser(
  tenantId: string,
  userId: string,
): Promise<boolean> {
  const result = await pool.query(
    `DELETE FROM users WHERE id = $1 AND tenant_id = $2 AND role IN ('agent', 'admin')`,
    [userId, tenantId],
  );
  return (result.rowCount ?? 0) > 0;
}
