import { describe, it, expect, afterEach } from 'vitest';
import { clearQuery, oauthErrorMessage, readQueryParam } from './oauth';

afterEach(() => {
  window.history.pushState({}, '', '/');
});

describe('oauthErrorMessage (unit)', () => {
  it('has a readable sentence for every code the server can send', () => {
    for (const code of [
      'access_denied', 'invalid_state', 'exchange_failed', 'invalid_token', 'email_not_verified',
      'not_linked', 'email_in_use', 'already_linked', 'unavailable',
    ]) {
      const message = oauthErrorMessage(code);
      expect(message, code).toBeTruthy();
      expect(message, code).not.toContain('_'); // never the raw code
    }
    expect(oauthErrorMessage(null)).toBeNull();
  });

  it('never shows text taken from the address for an unknown code', () => {
    const message = oauthErrorMessage('<img src=x onerror=alert(1)>');

    expect(message).toBe('Google sign-in failed. Please try again.');
  });
});

describe('address helpers (unit)', () => {
  it('reads a value from the address, and clears the query string', () => {
    window.history.pushState({}, '', '/login?error=not_linked&x=1');

    expect(readQueryParam('error')).toBe('not_linked');
    expect(readQueryParam('missing')).toBeNull();

    clearQuery();
    expect(window.location.search).toBe('');
    expect(window.location.pathname).toBe('/login');
  });
});