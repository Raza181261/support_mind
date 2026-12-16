import { describe, it, expect } from 'vitest';
import { challengeFor, randomToken } from './pkce';

describe('PKCE helpers (unit)', () => {
  it('makes unguessable, URL-safe tokens of the length PKCE needs', () => {
    const a = randomToken(32);
    const b = randomToken(32);

    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(a).toHaveLength(43); // PKCE verifiers must be 43 to 128 characters
  });

  it('computes the challenge exactly as RFC 7636 describes', () => {
    // The worked example from the RFC, Appendix B
    expect(challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
    );
  });

  it('gives a different challenge for a different verifier', () => {
    expect(challengeFor('one')).not.toBe(challengeFor('two'));
  });
});