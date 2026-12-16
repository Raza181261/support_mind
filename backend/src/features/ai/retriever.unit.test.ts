import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getEmbedder } from '../knowledge/embedder';
import { searchChunks } from '../knowledge/knowledge.repository';
import { TenantRetriever, toPassages } from './retriever';

vi.mock('../knowledge/embedder', () => ({ getEmbedder: vi.fn() }));
vi.mock('../knowledge/knowledge.repository', () => ({ searchChunks: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
});

describe('TenantRetriever (unit)', () => {
  it('embeds the question as a query and searches only the given company', async () => {
    const embed = vi.fn().mockResolvedValue([[0.1, 0.2]]);
    vi.mocked(getEmbedder).mockReturnValue(embed);
    vi.mocked(searchChunks).mockResolvedValue([
      { chunk_id: 'c1', source_id: 's1', title: 'returns.pdf', content: 'Items may be returned within 14 days.', score: 0.8 },
    ]);

    const documents = await new TenantRetriever('tenant-1', 3).invoke('Can I return this?');

    expect(embed).toHaveBeenCalledWith(['Can I return this?'], 'query');
    expect(searchChunks).toHaveBeenCalledWith('tenant-1', [0.1, 0.2], 3);
    expect(documents[0].pageContent).toBe('Items may be returned within 14 days.');
    expect(toPassages(documents)).toEqual([
      { chunkId: 'c1', sourceId: 's1', title: 'returns.pdf', content: 'Items may be returned within 14 days.', score: 0.8 },
    ]);
  });

  it('returns nothing for a company without knowledge', async () => {
    vi.mocked(getEmbedder).mockReturnValue(vi.fn().mockResolvedValue([[0.1]]));
    vi.mocked(searchChunks).mockResolvedValue([]);

    expect(await new TenantRetriever('tenant-1', 3).invoke('anything')).toEqual([]);
  });
});