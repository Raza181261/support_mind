import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EmbeddingError } from './embedder';
import * as repo from './ingestion.repository';
import { processSource } from './ingestion.service';
import { extractText, MIME_BY_KIND, ParseError } from './parsers';

vi.mock('./ingestion.repository');
vi.mock('./parsers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./parsers')>()),
  extractText: vi.fn(),
}));

const repoMock = vi.mocked(repo);
const source = { id: 's1', tenant_id: 't1', mime_type: MIME_BY_KIND.txt };

// Each paragraph becomes its own chunk (two together would not fit in 1000 characters)
const paragraphs = (count: number) =>
  Array.from({ length: count }, (_, i) => `Paragraph ${i} ` + 'x'.repeat(900)).join('\n\n');

const okEmbed = () => vi.fn(async (texts: string[]) => texts.map(() => [0.1]));

beforeEach(() => {
  vi.resetAllMocks();
  repoMock.claimSource.mockResolvedValue(source);
  repoMock.loadFile.mockResolvedValue(Buffer.from('file'));
  repoMock.replaceChunks.mockResolvedValue(true);
  vi.mocked(extractText).mockResolvedValue(paragraphs(70));
});

describe('processSource (unit)', () => {
  it('does nothing when there is nothing to claim (deleted, or already done)', async () => {
    repoMock.claimSource.mockResolvedValue(null);
    const embed = okEmbed();

    expect(await processSource('s1', { embed })).toBe('skipped');
    expect(repoMock.loadFile).not.toHaveBeenCalled();
    expect(embed).not.toHaveBeenCalled();
  });

  it('embeds in batches of 32 and saves every chunk with its vector', async () => {
    const embed = okEmbed();
    const onProgress = vi.fn(async () => undefined);

    expect(await processSource('s1', { embed, onProgress })).toBe('ready');

    const saved = repoMock.replaceChunks.mock.calls[0][2];
    expect(saved.length).toBeGreaterThan(64);
    expect(embed).toHaveBeenCalledTimes(Math.ceil(saved.length / 32));
    expect(onProgress).toHaveBeenCalledTimes(Math.ceil(saved.length / 32));
    expect(saved.every((chunk) => chunk.embedding[0] === 0.1)).toBe(true);
    expect(repoMock.replaceChunks).toHaveBeenCalledWith('s1', 't1', saved);
  });

  it('records a readable error when the file cannot be read, and embeds nothing', async () => {
    vi.mocked(extractText).mockRejectedValue(new ParseError('No readable text found.'));
    const embed = okEmbed();

    expect(await processSource('s1', { embed })).toBe('failed');
    expect(repoMock.markSourceFailed).toHaveBeenCalledWith('s1', 'No readable text found.');
    expect(embed).not.toHaveBeenCalled();
    expect(repoMock.replaceChunks).not.toHaveBeenCalled();
  });

  it('retries a temporary embedding error and then succeeds', async () => {
    vi.mocked(extractText).mockResolvedValue('Short text');
    const embed = vi
      .fn()
      .mockRejectedValueOnce(new EmbeddingError('busy', true))
      .mockResolvedValue([[0.1]]);

    expect(await processSource('s1', { embed, retryDelayMs: 0 })).toBe('ready');
    expect(embed).toHaveBeenCalledTimes(2);
  });

  it('does not retry an error that retrying cannot fix', async () => {
    vi.mocked(extractText).mockResolvedValue('Short text');
    const embed = vi.fn().mockRejectedValue(new EmbeddingError('no credits', false));

    expect(await processSource('s1', { embed, retryDelayMs: 0 })).toBe('failed');
    expect(embed).toHaveBeenCalledTimes(1);
    expect(repoMock.markSourceFailed).toHaveBeenCalledWith('s1', 'no credits');
  });

  it('gives up after the maximum number of attempts', async () => {
    vi.mocked(extractText).mockResolvedValue('Short text');
    const embed = vi.fn().mockRejectedValue(new EmbeddingError('busy', true));

    expect(await processSource('s1', { embed, retryDelayMs: 0, maxAttempts: 3 })).toBe('failed');
    expect(embed).toHaveBeenCalledTimes(3);
  });

  it('hides unexpected error details behind a generic message', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(extractText).mockRejectedValue(new Error('secret internal detail'));

    expect(await processSource('s1', { embed: okEmbed() })).toBe('failed');
    expect(repoMock.markSourceFailed).toHaveBeenCalledWith(
      's1',
      'Processing failed unexpectedly. Try re-indexing.'
    );
    errorLog.mockRestore();
  });

  it('reports "skipped" and does not mark a failure when the source changed meanwhile', async () => {
    repoMock.replaceChunks.mockResolvedValue(false);

    expect(await processSource('s1', { embed: okEmbed() })).toBe('skipped');
    expect(repoMock.markSourceFailed).not.toHaveBeenCalled();
  });

  it('refuses a document that would produce too many chunks', async () => {
    vi.mocked(extractText).mockResolvedValue(paragraphs(5));
    const embed = okEmbed();

    expect(await processSource('s1', { embed, maxChunks: 2 })).toBe('failed');
    expect(repoMock.markSourceFailed.mock.calls[0][1]).toMatch(/too large/);
    expect(embed).not.toHaveBeenCalled();
  });
});