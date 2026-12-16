import { describe, it, expect } from 'vitest';
import { fakeJwt } from '../../tests/fixtures';
import { clearGuestToken, loadGuestToken, saveGuestToken } from './guestSession';

const KEY = 'key123';
const STORAGE_KEY = 'supportmind:guest:key123';

describe('guest session storage (unit)', () => {
  it('stores a token and loads it back', () => {
    const token = fakeJwt(3600);

    saveGuestToken(KEY, token);

    expect(loadGuestToken(KEY)).toBe(token);
  });

  it('returns null when nothing is stored', () => {
    expect(loadGuestToken(KEY)).toBeNull();
  });

  it('drops an expired token', () => {
    localStorage.setItem(STORAGE_KEY, fakeJwt(-10));

    expect(loadGuestToken(KEY)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('clears a stored token', () => {
    saveGuestToken(KEY, fakeJwt(3600));

    clearGuestToken(KEY);

    expect(loadGuestToken(KEY)).toBeNull();
  });
});