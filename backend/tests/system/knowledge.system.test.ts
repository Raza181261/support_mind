import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import { startServer } from '../helpers/server';
import { makeClient } from '../helpers/http';
import { truncateAllTables, closeDb } from '../helpers/db';
import { createCompany } from '../helpers/factories';
import { fakeEmbedder } from '../helpers/fakeEmbedder';
import { EmbeddingError, setEmbedder } from '../../src/features/knowledge/embedder';
import { startIngestionWorker } from '../../src/features/knowledge/ingestion.worker';

let server: Awaited<ReturnType<typeof startServer>>;
let api: ReturnType<typeof makeClient>;
// let worker: { stop: () => Promise<void> } | null = null;

// Every worker is remembered the moment it STARTS to start, so a test that times out early
// can never leave a worker running for the next test
const startedWorkers: Array<Promise<{ stop: () => Promise<void> }>> = [];
function startWorker() {
  const started = startIngestionWorker();
  startedWorkers.push(started);
  return started;
}

beforeAll(async () => {
  setEmbedder(fakeEmbedder);
  server = await startServer();
  api = makeClient(server.baseUrl);
});
beforeEach(truncateAllTables);
// afterEach(async () => {
//   await worker?.stop();
//   worker = null;
//   setEmbedder(fakeEmbedder);
// });


afterEach(async () => {
  const started = startedWorkers.splice(0);
  await Promise.all(
    started.map(async (promise) => {
      try {
        await (await promise).stop();
      } catch {
        // it never managed to start, so there is nothing to stop
      }
    })
  );
  setEmbedder(fakeEmbedder);
}, 30_000);

afterAll(async () => {
  await server.close();
  await closeDb();
});

// Three sections of ~700 characters each, so they become three separate chunks
const section = (title: string, sentence: string, times: number) => `${title}. ${sentence} `.repeat(times).trim();
const FAQ = [
  section('Refund policy', 'You can return any item within thirty days for a full refund.', 9),
  section('Shipping', 'Orders leave our warehouse within two business days.', 11),
  section('Passwords', 'Use the reset link on the login page to choose a new password.', 10),
].join('\n\n');

async function uploadFile(token: string, filename: string, content: string) {
  const form = new FormData();
  form.append('file', new Blob([content], { type: 'text/plain' }), filename);
  const res = await fetch(`${server.baseUrl}/api/knowledge/sources`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  return { status: res.status, body: await res.json() };
}

type SourceView = { id: string; status: string; chunkCount: number; error: string | null };
async function sourceById(token: string, id: string) {
  const res = await api('GET', '/api/knowledge/sources', { token });
  return (res.body.sources as SourceView[]).find((s) => s.id === id);
}
const waitForStatus = (token: string, id: string, status: string) =>
  vi.waitFor(async () => expect((await sourceById(token, id))?.status).toBe(status), {
    timeout: 25_000,
    interval: 300,
  });


describe('System: knowledge base pipeline (needs Kafka running)', () => {
  it('an uploaded document travels through Kafka and becomes searchable', { timeout: 30_000 }, async () => {
    const acme = await createCompany('Acme Inc', 'admin@acme.test');
     await startWorker();

    const upload = await uploadFile(acme.adminToken, 'faq.txt', FAQ);
    expect(upload.status).toBe(202);
    expect(upload.body.source.status).toBe('pending');
    const id = upload.body.source.id as string;

    await waitForStatus(acme.adminToken, id, 'ready');
    expect((await sourceById(acme.adminToken, id))!.chunkCount).toBeGreaterThanOrEqual(3);

    const search = await api('POST', '/api/knowledge/search', {
      token: acme.adminToken,
      body: { query: 'refund policy', limit: 3 },
    });
    expect(search.status).toBe(200);
    expect(search.body.results[0].content).toContain('Refund policy');
  });

  it('shows a failure to the admin, and re-indexing recovers once the problem is fixed', { timeout: 30_000 }, async () => {
    const acme = await createCompany('Acme Inc', 'admin@acme.test');
    setEmbedder(async () => {
      throw new EmbeddingError('The OpenRouter account has no credits for embeddings.', false);
    });
    await startWorker();

    const upload = await uploadFile(acme.adminToken, 'faq.txt', FAQ);
    const id = upload.body.source.id as string;
    await waitForStatus(acme.adminToken, id, 'failed');
    expect((await sourceById(acme.adminToken, id))!.error).toMatch(/no credits/);

    setEmbedder(fakeEmbedder); // the problem is fixed
    const reindex = await api('POST', `/api/knowledge/sources/${id}/reindex`, { token: acme.adminToken });
    expect(reindex.status).toBe(202);

    await waitForStatus(acme.adminToken, id, 'ready');
  });

  it('keeps an upload waiting in Kafka while the worker is down, then processes it', { timeout: 30_000 }, async () => {
    const acme = await createCompany('Acme Inc', 'admin@acme.test');

    const upload = await uploadFile(acme.adminToken, 'faq.txt', FAQ); // no worker is running
    const id = upload.body.source.id as string;
    expect(upload.status).toBe(202);

    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect((await sourceById(acme.adminToken, id))!.status).toBe('pending');

    await startWorker(); // the worker comes back and finds the message waiting
    await waitForStatus(acme.adminToken, id, 'ready');
  });
});