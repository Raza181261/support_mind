import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readDocx, readPdf } from './readers';
import {
  cleanFilename,
  detectKind,
  extractText,
  kindFromMime,
  MIME_BY_KIND,
  normalizeText,
  ParseError,
  type FileKind,
} from './parsers';

vi.mock('./readers', () => ({ readPdf: vi.fn(), readDocx: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
});

const PDF = Buffer.from('%PDF-1.7\n...');
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]);

function errorOf(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('detectKind (unit)', () => {
  it('recognises text files by their extension, in any letter case', () => {
    expect(detectKind('faq.txt', Buffer.from('hello'))).toBe('txt');
    expect(detectKind('Guide.MD', Buffer.from('# Title'))).toBe('md');
    expect(detectKind('notes.markdown', Buffer.from('# Title'))).toBe('md');
  });

  it('recognises PDF and DOCX when their first bytes agree', () => {
    expect(detectKind('a.pdf', PDF)).toBe('pdf');
    expect(detectKind('a.docx', ZIP)).toBe('docx');
  });

  it('rejects types we cannot read', () => {
    for (const name of ['virus.exe', 'photo.png', 'noextension']) {
      expect(errorOf(() => detectKind(name, Buffer.from('x'))), name).toMatchObject({ statusCode: 415 });
    }
  });

  it('rejects a file whose content does not match its extension', () => {
    const text = Buffer.from('just some text');
    expect(errorOf(() => detectKind('fake.pdf', text))).toMatchObject({ statusCode: 400 });
    expect(errorOf(() => detectKind('fake.docx', text))).toMatchObject({ statusCode: 400 });
    expect(errorOf(() => detectKind('binary.txt', Buffer.from([0x68, 0x00, 0x69])))).toMatchObject({
      statusCode: 400,
    });
  });
});

describe('cleanFilename and normalizeText (unit)', () => {
  it('keeps only the file name and removes control characters', () => {
    expect(cleanFilename('C:\\Users\\me\\Report 2026.pdf')).toBe('Report 2026.pdf');
    expect(cleanFilename('../../etc/passwd.txt')).toBe('passwd.txt');
    expect(cleanFilename('bad\u0000name.txt')).toBe('badname.txt');
    expect(cleanFilename('   ')).toBe('document');
  });

  it('tidies extracted text', () => {
    const raw = '\uFEFFLine one\r\n\r\n\r\n\r\n-- 1 of 2 --\r\nLine two  \n';
    expect(normalizeText(raw)).toBe('Line one\n\nLine two');
  });
});

describe('extractText (unit)', () => {
  it('reads plain text directly and sends PDF and DOCX to their readers', async () => {
    expect(await extractText('txt', Buffer.from('\uFEFFHello\r\nworld'))).toBe('Hello\nworld');

    vi.mocked(readPdf).mockResolvedValue('From the PDF');
    vi.mocked(readDocx).mockResolvedValue('From the DOCX');
    expect(await extractText('pdf', PDF)).toBe('From the PDF');
    expect(await extractText('docx', ZIP)).toBe('From the DOCX');
  });

  it('turns a reader crash into a friendly error', async () => {
    vi.mocked(readPdf).mockRejectedValue(new Error('bad xref table'));

    const error = await extractText('pdf', PDF).catch((e) => e);

    expect(error).toBeInstanceOf(ParseError);
    expect(error.message).toMatch(/damaged or password protected/);
  });

  it('rejects a document with no readable text', async () => {
    await expect(extractText('txt', Buffer.from('  \n\n  '))).rejects.toThrow(/No readable text/);
  });
});

describe('kindFromMime (unit)', () => {
  it('maps stored MIME types back to file kinds', () => {
    for (const kind of Object.keys(MIME_BY_KIND) as FileKind[]) {
      expect(kindFromMime(MIME_BY_KIND[kind])).toBe(kind);
    }
    expect(() => kindFromMime('image/png')).toThrow(ParseError);
    expect(() => kindFromMime(null)).toThrow(ParseError);
  });
});