import type { KnowledgeSource } from "../src/lib/types";

export const knowledgeSource = (
  id: string,
  filename: string,
  status: KnowledgeSource['status'] = 'ready',
  overrides: Partial<KnowledgeSource> = {}
): KnowledgeSource => ({
  id,
  title: filename,
  filename,
  status,
  chunkCount: status === 'ready' ? 6 : 0,
  sizeBytes: 2048,
  error: null,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
  ...overrides,
});