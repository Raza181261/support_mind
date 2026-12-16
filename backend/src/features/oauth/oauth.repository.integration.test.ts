import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { pool } from '../../config/db';
import { truncateAllTables, closeDb } from '../../../tests/helpers/db';
import {
  createTenantWithGoogleAdmin, findUserByGoogleSub, googleSubOf, linkGoogle, loadAccount, unlinkGoogle,
} from './oauth.repository';

async function passwordUser(email = 'pw@example.test') {
  const tenant = await pool.query(`INSERT INTO tenants (name) VALUES ('Acme') RETURNING id`);
  const user = await pool.query(
    `INSERT INTO users (tenant_id, email, password_hash, role) VALUES ($1, $2, 'hash', 'admin') RETURNING id`,
    [tenant.rows[0].id, email]
  );
  return user.rows[0].id as string;
}
const count = async (table: string) => (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n as number;

beforeEach(truncateAllTables);
afterAll(closeDb);

describe('OAuth repository (integration)', () => {
  it('creates the company, a passwordless admin and the Google link together', async () => {
    const user = await createTenantWithGoogleAdmin({ companyName: 'Acme', email: 'ann@example.test', name: 'Ann', sub: 'sub-1' });

    expect(user).toMatchObject({ email: 'ann@example.test', role: 'admin', password_hash: null });
    expect((await findUserByGoogleSub('sub-1'))?.id).toBe(user.id);
    expect(await findUserByGoogleSub('someone-else')).toBeNull();
    const tenant = await pool.query('SELECT name FROM tenants WHERE id = $1', [user.tenant_id]);
    expect(tenant.rows[0].name).toBe('Acme');
  });

  it('leaves nothing behind when the email is already taken', async () => {
    await createTenantWithGoogleAdmin({ companyName: 'Acme', email: 'ann@example.test', name: null, sub: 'sub-1' });

    await expect(
      createTenantWithGoogleAdmin({ companyName: 'Other', email: 'ann@example.test', name: null, sub: 'sub-2' })
    ).rejects.toMatchObject({ code: '23505' });

    expect(await count('tenants')).toBe(1);
    expect(await count('oauth_accounts')).toBe(1);
  });

  it('connects and disconnects a Google account', async () => {
    const userId = await passwordUser();
    expect(await googleSubOf(userId)).toBeNull();

    await linkGoogle(userId, 'sub-9');
    expect(await googleSubOf(userId)).toBe('sub-9');
    expect((await findUserByGoogleSub('sub-9'))?.id).toBe(userId);

    expect(await unlinkGoogle(userId)).toBe(true);
    expect(await googleSubOf(userId)).toBeNull();
    expect(await unlinkGoogle(userId)).toBe(false);
  });

  it('does not let one Google account belong to two users', async () => {
    const first = await passwordUser('one@example.test');
    const second = await passwordUser('two@example.test');
    await linkGoogle(first, 'sub-9');

    await expect(linkGoogle(second, 'sub-9')).rejects.toMatchObject({ code: '23505' });
  });

  it('tells apart accounts with a password and accounts that only have Google', async () => {
    const withPassword = await passwordUser();
    const googleOnly = await createTenantWithGoogleAdmin({ companyName: 'G Co', email: 'g@example.test', name: null, sub: 'sub-g' });

    expect(await loadAccount(withPassword)).toEqual({ email: 'pw@example.test', role: 'admin', has_password: true, google_linked: false });
    expect(await loadAccount(googleOnly.id)).toEqual({ email: 'g@example.test', role: 'admin', has_password: false, google_linked: true });
    expect(await loadAccount('00000000-0000-4000-8000-000000000000')).toBeNull();
  });
});