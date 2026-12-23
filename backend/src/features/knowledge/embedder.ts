import { env } from "../../config/env";
import { fakeEmbedder } from './embedder.fake';

export type EmbeddingKind = "document" | "query";
export type Embedder = (
  texts: string[],
  kind?: EmbeddingKind,
) => Promise<number[][]>;

// retryable = true means "try again later" (busy, temporary error). false means retrying cannot help.
export class EmbeddingError extends Error {
  constructor(
    message: string,
    public retryable: boolean,
  ) {
    super(message);
    this.name = "EmbeddingError";
  }
}

function failureFor(status: number): EmbeddingError {
  if (status === 401 || status === 403) {
    return new EmbeddingError(
      "The embedding server rejected the API key (or the key is blocked).",
      false,
    );
  }
  if (status === 402)
    return new EmbeddingError("The embedding account has no credits.", false);
  if (status === 404) {
    return new EmbeddingError(
      "Unknown embedding address or model. Check EMBEDDING_URL and EMBEDDING_MODEL.",
      false,
    );
  }
  if (status === 413 || status === 422) {
    return new EmbeddingError(
      "The embedding server refused the batch (too many or too long texts). Lower EMBEDDING_BATCH_SIZE.",
      false,
    );
  }
  if (status === 429)
    return new EmbeddingError(
      "The embedding service is busy (rate limited).",
      true,
    );
  if (status >= 500)
    return new EmbeddingError(
      "The embedding service had a temporary error.",
      true,
    );
  return new EmbeddingError(
    `The embedding request was rejected (HTTP ${status}).`,
    false,
  );
}

// Some models want a short label in front of questions and documents. It is empty unless configured.
function withPrefix(texts: string[], kind: EmbeddingKind): string[] {
  const prefix =
    kind === "query" ? env.embeddingQueryPrefix : env.embeddingDocumentPrefix;
  return prefix ? texts.map((text) => prefix + text) : texts;
}

// Talks to any server that speaks the OpenAI "embeddings" format (OpenRouter does)
export const serverEmbedder: Embedder = async (texts, kind = "document") => {
  if (texts.length === 0) return [];

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (env.embeddingApiKey)
    headers.Authorization = `Bearer ${env.embeddingApiKey}`;

  let response: Response;
  try {
    response = await fetch(
      `${env.embeddingUrl.replace(/\/+$/, "")}/v1/embeddings`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: env.embeddingModel,
          input: withPrefix(texts, kind),
          encoding_format: "float",
        }),
        signal: AbortSignal.timeout(env.embeddingTimeoutMs),
      },
    );
  } catch {
    throw new EmbeddingError("Could not reach the embedding service.", true);
  }
  if (!response.ok) {
  const errorBody = await response.text();

  console.error("[embedding] OpenRouter request failed:", {
    status: response.status,
    body: errorBody,
    model: env.embeddingModel,
    inputCount: texts.length,
  });

  throw failureFor(response.status);
}

  let body: { data?: Array<{ embedding?: number[]; index?: number }> };
  try {
    body = await response.json();
  } catch {
    throw new EmbeddingError(
      "The embedding service sent an unreadable answer.",
      true,
    );
  }

  const items = [...(body.data ?? [])].sort(
    (a, b) => (a.index ?? 0) - (b.index ?? 0),
  );
  if (items.length !== texts.length) {
    throw new EmbeddingError(
      `Expected ${texts.length} embeddings but got ${items.length}.`,
      false,
    );
  }

  return items.map((item) => {
    const vector = item.embedding;
    if (!Array.isArray(vector) || vector.length !== env.embeddingDimensions) {
      throw new EmbeddingError(
        `The embedding has ${vector?.length ?? 0} numbers but the database expects ${env.embeddingDimensions}. Check EMBEDDING_MODEL.`,
        false,
      );
    }
    return vector;
  });
};

// Services ask for the current embedder. Tests swap in a fake one.
// let current: Embedder = serverEmbedder;
let current: Embedder = env.embeddingProvider === 'fake' ? fakeEmbedder : serverEmbedder;
export const getEmbedder = (): Embedder => current;
export function setEmbedder(embedder: Embedder): void {
  current = embedder;
}
