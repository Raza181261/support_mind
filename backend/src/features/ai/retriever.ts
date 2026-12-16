import { Document } from "@langchain/core/documents";
import {
  BaseRetriever,
  type BaseRetrieverInput,
} from "@langchain/core/retrievers";
import { getEmbedder } from "../knowledge/embedder";
import { searchChunks } from "../knowledge/knowledge.repository";
import type { Passage } from "./ai.types";

// A LangChain retriever over our own pgvector table. The company id is fixed in the
// constructor, so one company's question can never reach another company's documents.
export class TenantRetriever extends BaseRetriever {
  lc_namespace = ["supportmind", "retrievers"];

  constructor(
    private tenantId: string,
    private limit: number,
    fields?: BaseRetrieverInput,
  ) {
    super(fields);
  }

  async _getRelevantDocuments(query: string): Promise<Document[]> {
    const [vector] = await getEmbedder()([query], "query");
    const rows = await searchChunks(this.tenantId, vector, this.limit);
    return rows.map(
      (row) =>
        new Document({
          pageContent: row.content,
          metadata: {
            chunkId: row.chunk_id,
            sourceId: row.source_id,
            title: row.title,
            score: Number(row.score),
          },
        }),
    );
  }
}

export function toPassages(documents: Document[]): Passage[] {
  return documents.map((doc) => ({
    chunkId: doc.metadata.chunkId,
    sourceId: doc.metadata.sourceId,
    title: doc.metadata.title,
    content: doc.pageContent,
    score: doc.metadata.score,
  }));
}

export async function retrieveForTenant(
  tenantId: string,
  question: string,
  limit: number,
): Promise<Passage[]> {
  return toPassages(
    await new TenantRetriever(tenantId, limit).invoke(question),
  );
}
