import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { AccessTokenPayload } from '../auth/auth.types';
import { getEmbedder } from './embedder';
import * as ingestion from './ingestion.repository';
import { enqueueIngestion } from './knowledge.queue';
import * as repo from './knowledge.repository';
import {
  deleteSource,
  listSources,
  reindexSource,
  searchKnowledge,
  uploadSource,
} from './knowledge.service';

vi.mock('./knowledge.repository');
vi.mock('./ingestion.repository');
vi.mock('./knowledge.queue');
vi.mock('./embedder', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./embedder')>()),
  getEmbedder: vi.fn(),
}));

const repoMock = vi.mocked(repo);
const admin: AccessTokenPayload = { sub: 'admin-1', tenantId: 'tenant-1', role: 'admin' };

const row = (overrides: Partial<repo.SourceRecord> = {}): repo.SourceRecord => ({
  id: 's1',
  tenant_id: 'tenant-1',
  title: 'faq.txt',
  filename: 'faq.txt',
  mime_type: 'text/plain',
  size_bytes: 5,
  status: 'pending',
  chunk_count: 0,
  error: null,
  created_at: new Date('2026-01-01'),
  updated_at: new Date('2026-01-01'),
  ...overrides,
});

const txt = (name = 'faq.txt', content = 'hello') => ({ originalname: name, buffer: Buffer.from(content) });

beforeEach(() => {
  vi.resetAllMocks();
});

describe('uploadSource (unit)', () => {
  it('rejects a request without a file', async () => {
    await expect(uploadSource(admin, undefined)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('rejects an empty file', async () => {
    await expect(uploadSource(admin, txt('faq.txt', ''))).rejects.toMatchObject({ statusCode: 400 });
    expect(repoMock.createSource).not.toHaveBeenCalled();
  });

  it('rejects an unsupported file type before saving anything', async () => {
    await expect(uploadSource(admin, txt('virus.exe'))).rejects.toMatchObject({ statusCode: 415 });
    expect(repoMock.createSource).not.toHaveBeenCalled();
  });

  it('saves the file in the admin’s company and queues it for processing', async () => {
    repoMock.createSource.mockResolvedValue(row());

    const source = await uploadSource(admin, txt('../faq.txt', 'hello'));

    expect(repoMock.createSource).toHaveBeenCalledWith(
      'tenant-1',
      { filename: 'faq.txt', mimeType: 'text/plain', sizeBytes: 5 },
      Buffer.from('hello')
    );
    expect(enqueueIngestion).toHaveBeenCalledWith('s1', 'tenant-1');
    expect(source).toMatchObject({ id: 's1', status: 'pending', filename: 'faq.txt', chunkCount: 0 });
  });

  it('marks the source failed and answers 503 when the queue is down', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    repoMock.createSource.mockResolvedValue(row());
    vi.mocked(enqueueIngestion).mockRejectedValue(new Error('kafka down'));

    await expect(uploadSource(admin, txt())).rejects.toMatchObject({ statusCode: 503 });
    expect(vi.mocked(ingestion.markSourceFailed)).toHaveBeenCalledWith('s1', expect.stringMatching(/Re-index/));
    errorLog.mockRestore();
  });
});

describe('listSources and deleteSource (unit)', () => {
  it('lists only the admin’s own company', async () => {
    repoMock.listSources.mockResolvedValue([row()]);

    const sources = await listSources(admin);

    expect(repoMock.listSources).toHaveBeenCalledWith('tenant-1');
    expect(sources).toHaveLength(1);
  });

  it('answers 404 when there is nothing to delete', async () => {
    repoMock.deleteSource.mockResolvedValue(false);

    await expect(deleteSource(admin, 's1')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('deletes within the admin’s own company', async () => {
    repoMock.deleteSource.mockResolvedValue(true);

    await deleteSource(admin, 's1');

    expect(repoMock.deleteSource).toHaveBeenCalledWith('s1', 'tenant-1');
  });
});

describe('reindexSource (unit)', () => {
  it('answers 404 for an unknown source', async () => {
    repoMock.resetForReindex.mockResolvedValue(null);
    repoMock.findSource.mockResolvedValue(null);

    await expect(reindexSource(admin, 's1')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('answers 409 when the source is already being processed', async () => {
    repoMock.resetForReindex.mockResolvedValue(null);
    repoMock.findSource.mockResolvedValue(row({ status: 'processing' }));

    await expect(reindexSource(admin, 's1')).rejects.toMatchObject({ statusCode: 409 });
    expect(enqueueIngestion).not.toHaveBeenCalled();
  });

  it('queues a finished source again', async () => {
    repoMock.resetForReindex.mockResolvedValue(row({ status: 'pending' }));

    const source = await reindexSource(admin, 's1');

    expect(enqueueIngestion).toHaveBeenCalledWith('s1', 'tenant-1');
    expect(source.status).toBe('pending');
  });
});

describe('searchKnowledge (unit)', () => {
  it('embeds the question and searches inside the admin’s company', async () => {
    const embed = vi.fn().mockResolvedValue([[0.1, 0.2]]);
    vi.mocked(getEmbedder).mockReturnValue(embed);
    repoMock.searchChunks.mockResolvedValue([
      { chunk_id: 'c1', source_id: 's1', title: 'faq.txt', content: 'Refunds take 5 days.', score: 0.91 },
    ]);

    const results = await searchKnowledge(admin, 'refund?', 5);

    expect(embed).toHaveBeenCalledWith(['refund?']);
    expect(repoMock.searchChunks).toHaveBeenCalledWith('tenant-1', [0.1, 0.2], 5);
    expect(results).toEqual([
      { chunkId: 'c1', sourceId: 's1', title: 'faq.txt', content: 'Refunds take 5 days.', score: 0.91 },
    ]);
  });

  it('answers 502 when the embedding service fails', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(getEmbedder).mockReturnValue(vi.fn().mockRejectedValue(new Error('down')));

    await expect(searchKnowledge(admin, 'refund?', 5)).rejects.toMatchObject({ statusCode: 502 });
    expect(repoMock.searchChunks).not.toHaveBeenCalled();
    errorLog.mockRestore();
  });
});

describe('company scoping (unit)', () => {
  it('refuses an account that belongs to no company', async () => {
    const orphan: AccessTokenPayload = { sub: 'x', tenantId: null, role: 'admin' };

    await expect(listSources(orphan)).rejects.toMatchObject({ statusCode: 403 });
  });
});