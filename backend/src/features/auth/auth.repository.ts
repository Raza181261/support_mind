import { pool } from "../../config/db";
import type { UserRecord, RefreshTokenRecord } from "./auth.types";

export async function findUserByEmail(
  email: string,
): Promise<UserRecord | null> {
  const result = await pool.query<UserRecord>(
    "SELECT * FROM users WHERE email = $1",
    [email],
  );
  return result.rows[0] ?? null;
}

export async function findUserById(id: string): Promise<UserRecord | null> {
  const result = await pool.query<UserRecord>(
    "SELECT * FROM users WHERE id = $1",
    [id],
  );
  return result.rows[0] ?? null;
}

// Creates the company and its first admin together, or neither.
export async function createTenantWithAdmin(
  companyName: string,
  email: string,
  passwordHash: string,
): Promise<UserRecord> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tenant = await client.query<{ id: string }>(
      "INSERT INTO tenants (name) VALUES ($1) RETURNING id",
      [companyName],
    );
    const user = await client.query<UserRecord>(
      `INSERT INTO users (tenant_id, email, password_hash, role)
       VALUES ($1, $2, $3, 'admin') RETURNING *`,
      [tenant.rows[0].id, email, passwordHash],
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

export async function saveRefreshToken(
  userId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await pool.query(
    "INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
    [userId, tokenHash, expiresAt],
  );
}

export async function findRefreshToken(
  tokenHash: string,
): Promise<RefreshTokenRecord | null> {
  const result = await pool.query<RefreshTokenRecord>(
    "SELECT id, user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = $1",
    [tokenHash],
  );
  return result.rows[0] ?? null;
}

// Returns true only if THIS call revoked it (protects against two simultaneous refreshes)
export async function revokeRefreshToken(id: string): Promise<boolean> {
  const result = await pool.query(
    "UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL",
    [id],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function revokeAllUserRefreshTokens(
  userId: string,
): Promise<void> {
  await pool.query(
    "UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
    [userId],
  );
}
