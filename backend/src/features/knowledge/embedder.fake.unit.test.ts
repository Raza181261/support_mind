import { describe, it, expect, vi, afterEach } from 'vitest';
import { env } from '../../config/env';
import { fakeEmbedder, fakeVector } from './embedder.fake';

const dot = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i], 0);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('fake embedder (unit)', () => {
  it('returns vectors of the size the database expects, scaled to length 1', async () => {
    const [vector] = await fakeEmbedder(['Refunds take five days']);

    expect(vector).toHaveLength(env.embeddingDimensions);
    expect(Math.sqrt(dot(vector, vector))).toBeCloseTo(1, 5);
  });

  it('always gives the same vector for the same text', () => {
    expect(fakeVector('same text')).toEqual(fakeVector('same text'));
  });

  it('gives texts that share words a higher similarity than unrelated texts', () => {
    const question = fakeVector('what is the refund policy');

    expect(dot(question, fakeVector('refund policy thirty days'))).toBeGreaterThan(
      dot(question, fakeVector('shipping takes five days'))
    );
  });

  it('refuses to be switched on in production', async () => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('EMBEDDING_PROVIDER', 'fake');

    await expect(import('../../config/env')).rejects.toThrow(/tests only/);
  });
});