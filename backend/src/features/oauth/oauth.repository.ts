import { pool } from "../../config/db";
import type { UserRecord } from "../auth/auth.types";

export async function findUserByGoogleSub(
  sub: string,
): Promise<UserRecord | null> {
  const result = await pool.query<UserRecord>(
    `SELECT u.* FROM users u JOIN oauth_accounts o ON o.user_id = u.id
     WHERE o.provider = 'google' AND o.provider_user_id = $1`,
    [sub],
  );
  return result.rows[0] ?? null;
}

// A new company with a Google-only admin (no password), created together or not at all
export async function createTenantWithGoogleAdmin(input: {
  companyName: string;
  email: string;
  name: string | null;
  sub: string;
}): Promise<UserRecord> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tenant = await client.query<{ id: string }>(
      "INSERT INTO tenants (name) VALUES ($1) RETURNING id",
      [input.companyName],
    );
    const user = await client.query<UserRecord>(
      `INSERT INTO users (tenant_id, email, name, role) VALUES ($1, $2, $3, 'admin') RETURNING *`,
      [tenant.rows[0].id, input.email, input.name],
    );
    await client.query(
      `INSERT INTO oauth_accounts (user_id, provider, provider_user_id) VALUES ($1, 'google', $2)`,
      [user.rows[0].id, input.sub],
    );
    await client.query("COMMIT");
    return user.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function linkGoogle(userId: string, sub: string): Promise<void> {
  await pool.query(
    `INSERT INTO oauth_accounts (user_id, provider, provider_user_id) VALUES ($1, 'google', $2)`,
    [userId, sub],
  );
}

export async function googleSubOf(userId: string): Promise<string | null> {
  const result = await pool.query<{ provider_user_id: string }>(
    `SELECT provider_user_id FROM oauth_accounts WHERE user_id = $1 AND provider = 'google'`,
    [userId],
  );
  return result.rows[0]?.provider_user_id ?? null;
}

export async function unlinkGoogle(userId: string): Promise<boolean> {
  const result = await pool.query(
    `DELETE FROM oauth_accounts WHERE user_id = $1 AND provider = 'google'`,
    [userId],
  );
  return (result.rowCount ?? 0) > 0;
}

export type AccountRow = {
  email: string | null;
  role: string;
  has_password: boolean;
  google_linked: boolean;
};

export async function loadAccount(userId: string): Promise<AccountRow | null> {
  const result = await pool.query<AccountRow>(
    `SELECT u.email, u.role, (u.password_hash IS NOT NULL) AS has_password,
            EXISTS (SELECT 1 FROM oauth_accounts o WHERE o.user_id = u.id AND o.provider = 'google') AS google_linked
     FROM users u WHERE u.id = $1`,
    [userId],
  );
  return result.rows[0] ?? null;
}
