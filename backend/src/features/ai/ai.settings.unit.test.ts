import { describe, it, expect } from 'vitest';
import { DEFAULT_AI_SETTINGS, resolveAiSettings } from './ai.settings';

describe('resolveAiSettings (unit)', () => {
  it('uses the defaults when nothing is stored', () => {
    for (const stored of [undefined, null, {}, { ai: {} }]) {
      expect(resolveAiSettings(stored)).toEqual(DEFAULT_AI_SETTINGS);
    }
  });

  it('lets stored values override the defaults, one by one', () => {
    expect(resolveAiSettings({ ai: { minMatchScore: 0.4, enabled: false } })).toEqual({
      ...DEFAULT_AI_SETTINGS, minMatchScore: 0.4, enabled: false,
    });
  });

  it('falls back to the defaults for invalid values', () => {
    expect(resolveAiSettings({ ai: { minMatchScore: 7 } })).toEqual(DEFAULT_AI_SETTINGS);
    expect(resolveAiSettings({ ai: 'nonsense' })).toEqual(DEFAULT_AI_SETTINGS);
    expect(resolveAiSettings('nonsense')).toEqual(DEFAULT_AI_SETTINGS);
  });
});