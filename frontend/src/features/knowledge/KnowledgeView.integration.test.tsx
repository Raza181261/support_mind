import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { KnowledgeSource, User } from "../../lib/types";
import { signedInAdmin } from '../../../tests/fixtures';
import { knowledgeSource } from '../../../tests/knowledgeFixtures';
import { mockFetch } from '../../../tests/mockFetch';
import { renderWithStore } from '../../../tests/renderWithStore';
import { KnowledgeView } from './KnowledgeView';

const agentUser: User = { id: 'u-agent', tenantId: 't1', email: 'agent@acme.com', role: 'agent' };
const signedInAgent = { auth: { status: 'authenticated' as const, user: agentUser } };

const FAQ = knowledgeSource('s1', 'faq.txt', 'ready', { chunkCount: 6 });
const BROKEN = knowledgeSource('s2', 'broken.pdf', 'failed', { error: 'No readable text found.' });

type Routes = Parameters<typeof mockFetch>[0];

function setup(
  extraRoutes: Routes = {},
  options: { sources?: KnowledgeSource[]; signedIn?: typeof signedInAdmin | typeof signedInAgent } = {}
) {
  const fetchMock = mockFetch({
    'GET /api/knowledge/sources': { body: { sources: options.sources ?? [FAQ, BROKEN] } },
    ...extraRoutes,
  });
  // pollMs=30: documents in progress are re-checked every 30 ms instead of every 3 seconds
  const view = renderWithStore(<KnowledgeView pollMs={30} />, options.signedIn ?? signedInAdmin);
  return { fetchMock, user: userEvent.setup(), ...view };
}

const rowOf = (name: string) => within(screen.getByText(name).closest('li')!);
const callsTo = (fetchMock: ReturnType<typeof mockFetch>, method: string) =>
  fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') === method);

describe('KnowledgeView (integration)', () => {
  it('lists the documents with their status, size and number of passages', async () => {
    setup();

    await screen.findByText('faq.txt');
    expect(rowOf('faq.txt').getByText('Ready')).toBeInTheDocument();
    expect(rowOf('faq.txt').getByText(/2\.0 KB · 6 passages/)).toBeInTheDocument();
    expect(rowOf('broken.pdf').getByText('Failed')).toBeInTheDocument();
    expect(rowOf('broken.pdf').getByText('No readable text found.')).toBeInTheDocument();
  });

  it('shows a friendly message when there are no documents', async () => {
    setup({}, { sources: [] });

    expect(await screen.findByText(/No documents yet/)).toBeInTheDocument();
  });

  it('lets an agent look and search, but not change anything', async () => {
    setup({}, { signedIn: signedInAgent });

    await screen.findByText('faq.txt');
    expect(screen.getByText('Only admins can upload or remove documents.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Document file')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete|Re-index/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
  });

  it('rejects an unsupported or oversized file before sending anything', async () => {
    const { fetchMock } = setup();
    const user = userEvent.setup({ applyAccept: false }); // let the test choose a file the picker would hide
    await screen.findByText('faq.txt');
    const input = screen.getByLabelText('Document file');

    await user.upload(input, new File(['x'], 'virus.exe'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unsupported file type');

    const big = new File(['x'], 'big.txt');
    Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });
    await user.upload(input, big);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('too large'));

    expect(screen.getByRole('button', { name: 'Upload document' })).toBeDisabled();
    expect(callsTo(fetchMock, 'POST')).toHaveLength(0);
  });

  it('uploads a file and shows it as waiting', async () => {
    const created = knowledgeSource('s3', 'new.txt', 'pending');
    let uploaded = false; // the fake server remembers the upload, like a real one
    const { fetchMock, user } = setup({
      'GET /api/knowledge/sources': () => ({
        body: { sources: uploaded ? [created, FAQ, BROKEN] : [FAQ, BROKEN] },
      }),
      'POST /api/knowledge/sources': () => {
        uploaded = true;
        return { status: 202, body: { source: created } };
      },
    });
    await screen.findByText('faq.txt');
    const input = screen.getByLabelText('Document file') as HTMLInputElement;

    await user.upload(input, new File(['hello'], 'new.txt', { type: 'text/plain' }));
    await user.click(screen.getByRole('button', { name: 'Upload document' }));

    await screen.findByText('new.txt');
    expect(rowOf('new.txt').getByText('Waiting')).toBeInTheDocument();
    await waitFor(() => expect(input.value).toBe(''));
    const [post] = callsTo(fetchMock, 'POST');
    const form = post[1]!.body as FormData;
    expect((form.get('file') as File).name).toBe('new.txt');
    expect((post[1]!.headers as Record<string, string>)['Content-Type']).toBeUndefined();
  });

  it('shows the server’s reason when an upload is refused', async () => {
    const { user } = setup({
      'POST /api/knowledge/sources': {
        status: 503,
        body: { message: 'Could not start processing right now. Please try again.' },
      },
    });
    await screen.findByText('faq.txt');

    await user.upload(screen.getByLabelText('Document file'), new File(['hello'], 'new.txt'));
    await user.click(screen.getByRole('button', { name: 'Upload document' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not start processing right now');
    expect(screen.queryByText('new.txt')).not.toBeInTheDocument();
  });

  it('follows a document from waiting to ready by checking every few seconds', async () => {
    let checks = 0;
    mockFetch({
      'GET /api/knowledge/sources': () => {
        checks += 1;
        const ready = checks >= 3;
        return {
          body: { sources: [knowledgeSource('s1', 'faq.txt', ready ? 'ready' : 'pending', { chunkCount: ready ? 6 : 0 })] },
        };
      },
    });
    renderWithStore(<KnowledgeView pollMs={30} />, signedInAdmin);

    expect(await screen.findByText('Waiting')).toBeInTheDocument();
    expect(await screen.findByText('Ready')).toBeInTheDocument();
    expect(screen.getByText(/6 passages/)).toBeInTheDocument();
  });

  it('stops checking once nothing is in progress', async () => {
    const { fetchMock } = setup({}, { sources: [FAQ] });
    await screen.findByText('faq.txt');

    await new Promise((resolve) => setTimeout(resolve, 300)); // ten polling intervals

    expect(callsTo(fetchMock, 'GET')).toHaveLength(1);
  });

  it('deletes a document, but only after a confirmation', async () => {
    const { fetchMock, user } = setup({ 'DELETE /api/knowledge/sources/s2': { status: 204 } });
    await screen.findByText('broken.pdf');

    await user.click(screen.getByRole('button', { name: 'Delete broken.pdf' }));
    expect(screen.getByRole('button', { name: 'Confirm delete' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: 'Confirm delete' })).not.toBeInTheDocument();
    expect(callsTo(fetchMock, 'DELETE')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Delete broken.pdf' }));
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }));

    await waitFor(() => expect(screen.queryByText('broken.pdf')).not.toBeInTheDocument());
    expect(screen.getByText('faq.txt')).toBeInTheDocument();
    expect(callsTo(fetchMock, 'DELETE')).toHaveLength(1);
  });

  it('queues a failed document again', async () => {
    let queued = false;
    const { user } = setup({
      'GET /api/knowledge/sources': () => ({
        body: { sources: [FAQ, queued ? knowledgeSource('s2', 'broken.pdf', 'pending') : BROKEN] },
      }),
      'POST /api/knowledge/sources/s2/reindex': () => {
        queued = true;
        return { status: 202, body: { source: knowledgeSource('s2', 'broken.pdf', 'pending') } };
      },
    });
    await screen.findByText('broken.pdf');

    await user.click(screen.getByRole('button', { name: 'Re-index broken.pdf' }));

    await waitFor(() => expect(rowOf('broken.pdf').getByText('Waiting')).toBeInTheDocument());
    expect(rowOf('broken.pdf').queryByText('No readable text found.')).not.toBeInTheDocument();
  });

  it('shows why a document cannot be re-indexed yet', async () => {
    const { user } = setup({
      'POST /api/knowledge/sources/s2/reindex': {
        status: 409,
        body: { message: 'This source is already being processed.' },
      },
    });
    await screen.findByText('broken.pdf');

    await user.click(screen.getByRole('button', { name: 'Re-index broken.pdf' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('already being processed');
    expect(rowOf('broken.pdf').getByText('Failed')).toBeInTheDocument();
  });

  it('searches the knowledge base and shows the matching passages', async () => {
    const results = [
      { chunkId: 'c1', sourceId: 's1', title: 'faq.txt', content: 'Refunds are accepted within 30 days.', score: 0.8123 },
    ];
    const { fetchMock, user } = setup({ 'POST /api/knowledge/search': { body: { results } } });
    await screen.findByText('faq.txt');

    await user.type(screen.getByLabelText('Ask a question'), '  how long to return?  ');
    await user.click(screen.getByRole('button', { name: 'Search' }));

    const list = await screen.findByTestId('search-results');
    expect(within(list).getByText('Refunds are accepted within 30 days.')).toBeInTheDocument();
    expect(within(list).getByText('faq.txt')).toBeInTheDocument();
    expect(within(list).getByText(/0\.81/)).toBeInTheDocument();
    const [post] = callsTo(fetchMock, 'POST');
    expect(JSON.parse(post[1]!.body as string)).toEqual({ query: 'how long to return?', limit: 5 });
  });

  it('says so when nothing matches, and shows a search error', async () => {
    let searches = 0;
    const { user } = setup({
      'POST /api/knowledge/search': () =>
        ++searches === 1
          ? { body: { results: [] } }
          : { status: 502, body: { message: 'The embedding service is unavailable. Try again later.' } },
    });
    await screen.findByText('faq.txt');
    const box = screen.getByLabelText('Ask a question');

    await user.type(box, 'first');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('No matching passages found.')).toBeInTheDocument();

    await user.clear(box);
    await user.type(box, 'second');
    await user.click(screen.getByRole('button', { name: 'Search' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('embedding service is unavailable');
    expect(screen.queryByText('No matching passages found.')).not.toBeInTheDocument();
  });
});