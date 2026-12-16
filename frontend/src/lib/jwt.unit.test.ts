import { describe, it, expect } from 'vitest';
import { fakeJwt } from '../../tests/fixtures';
import { getTokenExpiry, msUntilRefresh } from './jwt';

describe('getTokenExpiry (unit)', () => {
  it('reads the expiry time from a token', () => {
    const expiry = getTokenExpiry(fakeJwt(900));

    expect(expiry).toBeGreaterThan(Date.now() + 890_000);
    expect(expiry).toBeLessThanOrEqual(Date.now() + 900_000);
  });

  it('returns null for something that is not a token', () => {
    expect(getTokenExpiry('not-a-token')).toBeNull();
    expect(getTokenExpiry('a.b.c')).toBeNull();
  });

  it('returns null when the token has no expiry', () => {
    expect(getTokenExpiry(`x.${btoa('{}')}.y`)).toBeNull();
  });
});

describe('msUntilRefresh (unit)', () => {
  it('refreshes one minute before the token expires', () => {
    const delay = msUntilRefresh(fakeJwt(900), Date.now());

    expect(delay).toBeGreaterThan(830_000);
    expect(delay).toBeLessThanOrEqual(840_000);
  });

  it('never waits less than five seconds', () => {
    expect(msUntilRefresh(fakeJwt(10))).toBe(5_000);
  });

  it('falls back to one minute when the expiry is unknown', () => {
    expect(msUntilRefresh(null)).toBe(60_000);
    expect(msUntilRefresh('garbage')).toBe(60_000);
  });
});