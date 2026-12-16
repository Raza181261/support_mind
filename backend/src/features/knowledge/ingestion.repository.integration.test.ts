import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { pool } from '../../config/db';
import { truncateAllTables, closeDb } from '../../../tests/helpers/db';
import { fakeVector } from '../../../tests/helpers/fakeEmbedder';
import { claimSource, loadFile, markSourceFailed, replaceChunks } from './ingestion.repository';
import { createSource, resetForReindex, searchChunks } from './knowledge.repository';

async function createTenant(name = 'Acme') {
  const r = await pool.query('INSERT INTO tenants (name) VALUES ($1) RETURNING id', [name]);
  return r.rows[0].id as string;
}

const newSource = (tenantId: string, text = 'hello world') =>
  createSource(tenantId, { filename: 'faq.txt', mimeType: 'text/plain', sizeBytes: text.length }, Buffer.from(text));

const chunk = (content: string) => ({ content, embedding: fakeVector(content) });

async function statusOf(id: string) {
  const r = await pool.query('SELECT status, chunk_count, error FROM knowledge_sources WHERE id = $1', [id]);
  return r.rows[0] as { status: string; chunk_count: number; error: string | null };
}

const countRows = async (table: string) =>
  (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n as number;

beforeEach(truncateAllTables);
afterAll(closeDb);

describe('ingestion repository (integration)', () => {
  it('claims a pending source, and never a finished or unknown one', async () => {
    const tenantId = await createTenant();
    const source = await newSource(tenantId);

    expect(await claimSource(source.id)).toMatchObject({ id: source.id, tenant_id: tenantId });
    expect((await statusOf(source.id)).status).toBe('processing');
    expect(await claimSource(source.id)).not.toBeNull(); // a crashed worker's source can be picked up again
    expect(await loadFile(source.id)).toEqual(Buffer.from('hello world'));

    await replaceChunks(source.id, tenantId, [chunk('a')]);
    expect(await claimSource(source.id)).toBeNull(); // already ready (a duplicate Kafka message)
    expect(await claimSource('00000000-0000-4000-8000-000000000000')).toBeNull();
  });

  it('stores chunks in order and marks the source ready', async () => {
    const tenantId = await createTenant();
    const source = await newSource(tenantId);
    await claimSource(source.id);

    expect(await replaceChunks(source.id, tenantId, [chunk('first'), chunk('second'), chunk('third')])).toBe(true);

    expect(await statusOf(source.id)).toEqual({ status: 'ready', chunk_count: 3, error: null });
    const rows = await pool.query(
      'SELECT chunk_index, content FROM knowledge_chunks WHERE source_id = $1 ORDER BY chunk_index',
      [source.id]
    );
    expect(rows.rows).toEqual([
      { chunk_index: 0, content: 'first' },
      { chunk_index: 1, content: 'second' },
      { chunk_index: 2, content: 'third' },
    ]);
  });

  it('replaces the old chunks when a source is processed again', async () => {
    const tenantId = await createTenant();
    const source = await newSource(tenantId);
    await claimSource(source.id);
    await replaceChunks(source.id, tenantId, [chunk('old one'), chunk('old two')]);

    expect((await resetForReindex(source.id, tenantId))?.status).toBe('pending');
    await claimSource(source.id);
    await replaceChunks(source.id, tenantId, [chunk('new only')]);

    const rows = await pool.query('SELECT content FROM knowledge_chunks WHERE source_id = $1', [source.id]);
    expect(rows.rows).toEqual([{ content: 'new only' }]);
    expect((await statusOf(source.id)).chunk_count).toBe(1);
  });

  it('changes nothing when the source is not being processed', async () => {
    const tenantId = await createTenant();
    const source = await newSource(tenantId); // still "pending"

    expect(await replaceChunks(source.id, tenantId, [chunk('x')])).toBe(false);

    expect(await countRows('knowledge_chunks')).toBe(0);
    expect((await statusOf(source.id)).status).toBe('pending');
  });

  it('records a failure, but never overwrites a finished source', async () => {
    const tenantId = await createTenant();
    const failing = await newSource(tenantId);
    await claimSource(failing.id);
    await markSourceFailed(failing.id, 'No readable text found.');
    expect(await statusOf(failing.id)).toMatchObject({ status: 'failed', error: 'No readable text found.' });

    const done = await newSource(tenantId);
    await claimSource(done.id);
    await replaceChunks(done.id, tenantId, [chunk('ok')]);
    await markSourceFailed(done.id, 'late failure');
    expect((await statusOf(done.id)).status).toBe('ready');
  });

  it('removes the file and the chunks when a source is deleted', async () => {
    const tenantId = await createTenant();
    const source = await newSource(tenantId);
    await claimSource(source.id);
    await replaceChunks(source.id, tenantId, [chunk('a'), chunk('b')]);

    await pool.query('DELETE FROM knowledge_sources WHERE id = $1', [source.id]);

    expect(await countRows('source_files')).toBe(0);
    expect(await countRows('knowledge_chunks')).toBe(0);
  });

  it('searches by meaning, best match first, and only inside one company', async () => {
    const acme = await createTenant('Acme');
    const globex = await createTenant('Globex');
    for (const [tenantId, texts] of [
      [acme, ['refund policy thirty days', 'shipping takes five days']],
      [globex, ['refund policy for globex customers']],
    ] as const) {
      const source = await newSource(tenantId);
      await claimSource(source.id);
      await replaceChunks(source.id, tenantId, texts.map(chunk));
    }

    const results = await searchChunks(acme, fakeVector('how long is the refund policy'), 5);

    expect(results.map((r) => r.content)).toEqual(['refund policy thirty days', 'shipping takes five days']);
    expect(results[0].score).toBeGreaterThan(results[1].score);
  });
});