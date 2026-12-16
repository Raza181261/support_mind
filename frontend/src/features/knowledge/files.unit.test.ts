import { describe, it, expect } from 'vitest';
import { formatBytes, validateFile } from './files';

describe('validateFile (unit)', () => {
  it('accepts the supported types in any letter case', () => {
    for (const name of ['a.txt', 'Guide.MD', 'notes.markdown', 'report.PDF', 'letter.docx']) {
      expect(validateFile({ name, size: 100 }), name).toBeNull();
    }
  });

  it('rejects unsupported types', () => {
    for (const name of ['virus.exe', 'photo.png', 'noextension']) {
      expect(validateFile({ name, size: 100 }), name).toMatch(/Unsupported file type/);
    }
  });

  it('rejects empty and oversized files', () => {
    expect(validateFile({ name: 'a.txt', size: 0 })).toMatch(/empty/);
    expect(validateFile({ name: 'a.txt', size: 10 * 1024 * 1024 + 1 })).toMatch(/too large/);
    expect(validateFile({ name: 'a.txt', size: 10 * 1024 * 1024 })).toBeNull();
  });
});

describe('formatBytes (unit)', () => {
  it('writes sizes the way people read them', () => {
    expect(formatBytes(500)).toBe('500 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatBytes(null)).toBe('');
  });
});