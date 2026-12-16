import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { pool } from '../../config/db';
import { truncateAllTables, closeDb } from '../../../tests/helpers/db';
import { fakeEmbedder, fakeVector } from '../../../tests/helpers/fakeEmbedder';
import { bearer, createAgent, createCompany, createGuest } from '../../../tests/helpers/factories';
import { setEmbedder } from './embedder';
import { claimSource, replaceChunks } from './ingestion.repository';
import { enqueueIngestion } from './knowledge.queue';
import { createSource } from './knowledge.repository';

// No Kafka in these tests: we only check that the API asks for processing
vi.mock('./knowledge.queue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./knowledge.queue')>()),
  enqueueIngestion: vi.fn(),
}));
const enqueueMock = vi.mocked(enqueueIngestion);

beforeAll(() => setEmbedder(fakeEmbedder));
beforeEach(async () => {
  await truncateAllTables();
  enqueueMock.mockReset();
  enqueueMock.mockResolvedValue(undefined);
});
afterAll(closeDb);

async function setup() {
  const acme = await createCompany('Acme', 'admin@acme.com');
  const agent = await createAgent(acme.adminToken, 'agent@acme.com');
  const alice = await createGuest(acme.widgetKey, 'Alice');
  const globex = await createCompany('Globex', 'admin@globex.com');
  return { acme, agent, alice, globex };
}

const upload = (token: string, content: string | Buffer, filename = 'faq.txt') =>
  request(app).post('/api/knowledge/sources').set(bearer(token)).attach('file', Buffer.from(content), filename);

const countSources = async () =>
  (await pool.query('SELECT count(*)::int AS n FROM knowledge_sources')).rows[0].n as number;

async function seedReadySource(tenantId: string, filename: string, texts: string[]) {
  const source = await createSource(tenantId, { filename, mimeType: 'text/plain', sizeBytes: 10 }, Buffer.from('seed'));
  await claimSource(source.id);
  await replaceChunks(source.id, tenantId, texts.map((content) => ({ content, embedding: fakeVector(content) })));
  return source;
}

describe('POST /api/knowledge/sources (integration)', () => {
  it('saves the file, answers 202 and asks for processing', async () => {
    const { acme } = await setup();
    const text = 'Refunds are accepted within 30 days.';

    const res = await upload(acme.adminToken, text, 'refunds.txt');

    expect(res.status).toBe(202);
    expect(res.body.source).toMatchObject({
      filename: 'refunds.txt',
      status: 'pending',
      chunkCount: 0,
      sizeBytes: Buffer.byteLength(text),
    });
    const saved = await pool.query(
      `SELECT s.status, s.tenant_id, f.data FROM knowledge_sources s
       JOIN source_files f ON f.source_id = s.id WHERE s.id = $1`,
      [res.body.source.id]
    );
    expect(saved.rows[0].tenant_id).toBe(acme.tenantId);
    expect(saved.rows[0].data.toString()).toBe(text);
    expect(enqueueMock).toHaveBeenCalledWith(res.body.source.id, acme.tenantId);
  });

  it('is for admins only', async () => {
    const { agent, alice } = await setup();

    expect((await upload(agent.token, 'x')).status).toBe(403);
    expect((await upload(alice.token, 'x')).status).toBe(403);
    expect((await request(app).post('/api/knowledge/sources')).status).toBe(401);
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it('rejects files it cannot use and stores nothing', async () => {
    const { acme } = await setup();

    const noFile = await request(app).post('/api/knowledge/sources').set(bearer(acme.adminToken));
    expect(noFile.status).toBe(400);
    expect((await upload(acme.adminToken, 'x', 'virus.exe')).status).toBe(415);
    expect((await upload(acme.adminToken, 'not a pdf', 'fake.pdf')).status).toBe(400);
    expect((await upload(acme.adminToken, '', 'empty.txt')).status).toBe(400);

    expect(await countSources()).toBe(0);
  });

  it('rejects a file over 10 MB', async () => {
    const { acme } = await setup();

    const res = await upload(acme.adminToken, Buffer.alloc(10 * 1024 * 1024 + 1, 97), 'big.txt');

    expect(res.status).toBe(413);
    expect(await countSources()).toBe(0);
  });

  it('answers 503 and marks the source failed when the queue is down', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { acme } = await setup();
    enqueueMock.mockRejectedValue(new Error('kafka down'));

    const res = await upload(acme.adminToken, 'hello');

    expect(res.status).toBe(503);
    const rows = await pool.query('SELECT status, error FROM knowledge_sources');
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0].status).toBe('failed');
    expect(rows.rows[0].error).toMatch(/Re-index/);
    errorLog.mockRestore();
  });
});

describe('GET, DELETE and re-index (integration)', () => {
  it('lists only the company’s own sources, newest first, for admins and agents', async () => {
    const { acme, agent, globex } = await setup();
    await seedReadySource(acme.tenantId, 'older.txt', ['a']);
    await seedReadySource(acme.tenantId, 'newer.txt', ['b']);
    await seedReadySource(globex.tenantId, 'secret.txt', ['c']);

    const res = await request(app).get('/api/knowledge/sources').set(bearer(agent.token));

    expect(res.status).toBe(200);
    expect(res.body.sources.map((s: { filename: string }) => s.filename)).toEqual(['newer.txt', 'older.txt']);
    expect(res.body.sources[0]).toMatchObject({ status: 'ready', chunkCount: 1 });
  });

  it('refuses to delete another company’s source, a malformed id, or to let agents delete', async () => {
    const { acme, agent, globex } = await setup();
    const source = await seedReadySource(acme.tenantId, 'faq.txt', ['a']);

    const other = await request(app).delete(`/api/knowledge/sources/${source.id}`).set(bearer(globex.adminToken));
    const malformed = await request(app).delete('/api/knowledge/sources/not-a-uuid').set(bearer(acme.adminToken));
    const byAgent = await request(app).delete(`/api/knowledge/sources/${source.id}`).set(bearer(agent.token));

    expect(other.status).toBe(404);
    expect(malformed.status).toBe(404);
    expect(byAgent.status).toBe(403);
    expect(await countSources()).toBe(1);
  });

  it('deletes a source together with its file and chunks', async () => {
    const { acme } = await setup();
    const source = await seedReadySource(acme.tenantId, 'faq.txt', ['a', 'b']);

    await request(app).delete(`/api/knowledge/sources/${source.id}`).set(bearer(acme.adminToken)).expect(204);

    for (const table of ['knowledge_sources', 'source_files', 'knowledge_chunks']) {
      const r = await pool.query(`SELECT count(*)::int AS n FROM ${table}`);
      expect(r.rows[0].n, table).toBe(0);
    }
  });

  it('will not re-index a source that is still being processed, or one from another company', async () => {
    const { acme, globex } = await setup();
    const pending = await createSource(acme.tenantId, { filename: 'a.txt', mimeType: 'text/plain', sizeBytes: 1 }, Buffer.from('a'));

    const busy = await request(app).post(`/api/knowledge/sources/${pending.id}/reindex`).set(bearer(acme.adminToken));
    const other = await request(app).post(`/api/knowledge/sources/${pending.id}/reindex`).set(bearer(globex.adminToken));

    expect(busy.status).toBe(409);
    expect(other.status).toBe(404);
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it('queues a failed source again', async () => {
    const { acme } = await setup();
    const source = await createSource(acme.tenantId, { filename: 'a.txt', mimeType: 'text/plain', sizeBytes: 1 }, Buffer.from('a'));
    await pool.query(`UPDATE knowledge_sources SET status = 'failed', error = 'boom' WHERE id = $1`, [source.id]);

    const res = await request(app).post(`/api/knowledge/sources/${source.id}/reindex`).set(bearer(acme.adminToken));

    expect(res.status).toBe(202);
    expect(res.body.source).toMatchObject({ status: 'pending', error: null });
    expect(enqueueMock).toHaveBeenCalledWith(source.id, acme.tenantId);
  });
});

describe('POST /api/knowledge/search (integration)', () => {
  it('finds the best passage, and only in the caller’s own company', async () => {
    const { acme, agent, globex } = await setup();
    await seedReadySource(acme.tenantId, 'acme-faq.txt', ['refund policy thirty days', 'shipping takes five days']);
    await seedReadySource(globex.tenantId, 'globex-faq.txt', ['refund policy for globex customers']);

    const res = await request(app)
      .post('/api/knowledge/search')
      .set(bearer(agent.token))
      .send({ query: 'what is the refund policy', limit: 5 });

    expect(res.status).toBe(200);
    expect(res.body.results[0].content).toBe('refund policy thirty days');
    expect(res.body.results.every((r: { title: string }) => r.title === 'acme-faq.txt')).toBe(true);
    expect(res.body.results[0].score).toBeGreaterThan(res.body.results[1].score);
  });

  it('validates the request and keeps customers out', async () => {
    const { acme, alice } = await setup();
    const search = (token: string, body: object) =>
      request(app).post('/api/knowledge/search').set(bearer(token)).send(body);

    expect((await search(acme.adminToken, {})).status).toBe(400);
    expect((await search(acme.adminToken, { query: '   ' })).status).toBe(400);
    expect((await search(acme.adminToken, { query: 'x', limit: 50 })).status).toBe(400);
    expect((await search(alice.token, { query: 'refund' })).status).toBe(403);
  });
});