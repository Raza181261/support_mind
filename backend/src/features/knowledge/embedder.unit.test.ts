import { describe, it, expect, vi, afterEach } from 'vitest';
import { env } from '../../config/env';
import { serverEmbedder } from './embedder';

const vector = (value: number) => Array.from({ length: env.embeddingDimensions }, () => value);
// const reply = (body: unknown, status = 200) =>
//   ({ ok: status < 400, status, json: async () => body }) as unknown as Response;

const reply = (body: unknown, status = 200) =>
  ({
    ok: status < 400,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  }) as unknown as Response;

function stubFetch(response: Response | Error) {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

type FetchMock = ReturnType<typeof stubFetch>;
const callOf = (fetchMock: FetchMock, call = 0) =>
  fetchMock.mock.calls[call] as unknown as [string, RequestInit];
const sentBody = (fetchMock: FetchMock, call = 0) =>
  JSON.parse(callOf(fetchMock, call)[1].body as string);

afterEach(() => {
  vi.unstubAllGlobals();
  env.embeddingApiKey = '';
  env.embeddingQueryPrefix = '';
  env.embeddingDocumentPrefix = '';
});

describe('serverEmbedder (unit)', () => {
  it('sends the texts in one request and returns the vectors in input order', async () => {
    const fetchMock = stubFetch(
      reply({ data: [{ index: 1, embedding: vector(2) }, { index: 0, embedding: vector(1) }] })
    );

    const result = await serverEmbedder(['first', 'second']);

    expect(result).toEqual([vector(1), vector(2)]);
    expect(callOf(fetchMock)[0]).toBe(`${env.embeddingUrl}/v1/embeddings`);
    expect(sentBody(fetchMock)).toEqual({
      model: env.embeddingModel,
      input: ['first', 'second'],
      encoding_format: 'float',
    });
  });

  it('sends texts unchanged by default, and adds a prefix only when one is configured', async () => {
    const fetchMock = stubFetch(reply({ data: [{ index: 0, embedding: vector(1) }] }));

    await serverEmbedder(['What is the refund policy?'], 'query');
    env.embeddingQueryPrefix = 'query: ';
    env.embeddingDocumentPrefix = 'passage: ';
    await serverEmbedder(['What is the refund policy?'], 'query');
    await serverEmbedder(['Refunds take 5 days.'], 'document');

    expect(sentBody(fetchMock, 0).input).toEqual(['What is the refund policy?']);
    expect(sentBody(fetchMock, 1).input).toEqual(['query: What is the refund policy?']);
    expect(sentBody(fetchMock, 2).input).toEqual(['passage: Refunds take 5 days.']);
  });

  it('sends an API key only when one is configured', async () => {
    const fetchMock = stubFetch(reply({ data: [{ index: 0, embedding: vector(1) }] }));
    const headersOf = (call: number) => callOf(fetchMock, call)[1].headers as Record<string, string>;

    await serverEmbedder(['x']);
    env.embeddingApiKey = 'secret';
    await serverEmbedder(['x']);

    expect(headersOf(0).Authorization).toBeUndefined();
    expect(headersOf(1).Authorization).toBe('Bearer secret');
  });

  it('marks busy and temporary errors as worth retrying', async () => {
    for (const status of [429, 500, 502, 503]) {
      stubFetch(reply({}, status));
      const error = await serverEmbedder(['x']).catch((e) => e);
      expect(error.retryable, String(status)).toBe(true);
    }
  });

  it('marks rejected requests as not worth retrying, and explains a missing balance', async () => {
    for (const status of [400, 401, 402, 403, 404, 413, 422]) {
      stubFetch(reply({}, status));
      const error = await serverEmbedder(['x']).catch((e) => e);
      expect(error.retryable, String(status)).toBe(false);
    }

    stubFetch(reply({}, 402));
    await expect(serverEmbedder(['x'])).rejects.toThrow(/no credits/);
  });

  it('treats an unreachable service as worth retrying', async () => {
    stubFetch(new TypeError('fetch failed'));

    await expect(serverEmbedder(['x'])).rejects.toMatchObject({ retryable: true });
  });

  it('rejects vectors of the wrong size', async () => {
    stubFetch(reply({ data: [{ index: 0, embedding: [0.1, 0.2] }] }));

    const error = await serverEmbedder(['x']).catch((e) => e);

    expect(error.retryable).toBe(false);
    expect(error.message).toContain(String(env.embeddingDimensions));
  });

  it('does nothing for an empty list', async () => {
    const fetchMock = stubFetch(reply({}));

    expect(await serverEmbedder([])).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});