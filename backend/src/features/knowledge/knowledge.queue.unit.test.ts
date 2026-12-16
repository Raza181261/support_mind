import { describe, it, expect, vi } from 'vitest';
import { publishJson } from '../../config/kafka';
import { enqueueIngestion, parseIngestionMessage } from './knowledge.queue';

vi.mock('../../config/kafka', () => ({
  publishJson: vi.fn(),
  TOPICS: { documentUploaded: 'document.uploaded' },
}));

const SOURCE = '3f2b8c1e-5d4a-4e7b-9a10-2c6d8e0f1a23';
const TENANT = '9a7c1d2e-6b5f-4c3a-8e10-1d2c3b4a5f60';

describe('ingestion queue (unit)', () => {
  it('publishes the ids, keyed by the source id so its messages stay in order', async () => {
    await enqueueIngestion(SOURCE, TENANT);

    expect(publishJson).toHaveBeenCalledWith('document.uploaded', SOURCE, {
      sourceId: SOURCE,
      tenantId: TENANT,
    });
  });

  it('reads a valid message', () => {
    const raw = Buffer.from(JSON.stringify({ sourceId: SOURCE, tenantId: TENANT }));

    expect(parseIngestionMessage(raw)).toEqual({ sourceId: SOURCE, tenantId: TENANT });
  });

  it('ignores anything malformed', () => {
    expect(parseIngestionMessage(null)).toBeNull();
    expect(parseIngestionMessage(Buffer.from('not json'))).toBeNull();
    expect(parseIngestionMessage(Buffer.from('{"sourceId":"nope","tenantId":"nope"}'))).toBeNull();
  });
});