import { publishJson, TOPICS } from '../../config/kafka';
import { isUuid } from '../../shared/utils/uuid';

export type IngestionMessage = { sourceId: string; tenantId: string };

export async function enqueueIngestion(sourceId: string, tenantId: string): Promise<void> {
  const message: IngestionMessage = { sourceId, tenantId };
  await publishJson(TOPICS.documentUploaded, sourceId, message); // key = sourceId
}

// Never trust a message: anything malformed is ignored instead of crashing the worker
export function parseIngestionMessage(raw: Buffer | null): IngestionMessage | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw.toString('utf8'));
    if (isUuid(data?.sourceId) && isUuid(data?.tenantId)) {
      return { sourceId: data.sourceId, tenantId: data.tenantId };
    }
  } catch {
    // not JSON
  }
  return null;
}