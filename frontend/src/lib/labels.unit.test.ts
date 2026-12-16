import { describe, it, expect } from 'vitest';
import { customerLabel, formatTime } from './labels';

describe('customerLabel (unit)', () => {
  it('names a guest from the start of their id', () => {
    expect(customerLabel({ customerId: 'a1b2c3d4-0000-4000-8000-000000000000' })).toBe('Guest A1B2');
  });

  it('falls back when the customer is unknown', () => {
    expect(customerLabel({ customerId: null })).toBe('Guest');
  });
});

describe('formatTime (unit)', () => {
  it('formats a valid date', () => {
    expect(formatTime('2026-01-01T10:00:00.000Z')).toMatch(/\d/);
  });

  it('returns empty text for an invalid date', () => {
    expect(formatTime('not a date')).toBe('');
  });
});