import { describe, it, expect } from 'vitest';
import { knowledgeSource } from '../../../tests/knowledgeFixtures';
import { logout, sessionEnded } from '../auth/authSlice';
import reducer, {
  deleteSource,
  fetchSources,
  reindexSource,
  uploadSource,
  type KnowledgeState,
} from './knowledgeSlice';

const initial = reducer(undefined, { type: 'init' });
const withState = (patch: Partial<KnowledgeState>): KnowledgeState => ({ ...initial, ...patch });

const faq = knowledgeSource('s1', 'faq.txt');
const notes = knowledgeSource('s2', 'notes.md', 'pending');

describe('knowledge reducer (unit)', () => {
  it('replaces the list when it arrives and marks it as loaded', () => {
    const state = reducer(initial, fetchSources.fulfilled({ sources: [faq], version: 0 }, 'request-id'));

    expect(state).toMatchObject({ items: [faq], loaded: true, error: null });
  });

  it('keeps the list and remembers the error when loading fails', () => {
    const before = withState({ items: [faq], loaded: true });

    const state = reducer(before, fetchSources.rejected(new Error('Network down'), 'request-id'));

    expect(state.items).toEqual([faq]);
    expect(state.error).toBe('Network down');
  });

  it('ignores a list that was requested before the latest change', () => {
    const before = withState({ items: [faq, notes], loaded: true, version: 1 });

    const state = reducer(before, fetchSources.fulfilled({ sources: [faq], version: 0 }, 'request-id'));

    expect(state.items).toEqual([faq, notes]);
  });

  it('puts an uploaded document on top, once', () => {
    const file = new File(['x'], 'notes.md');
    let state = reducer(withState({ items: [faq], loaded: true }), uploadSource.fulfilled(notes, 'request-id', file));
    state = reducer(state, uploadSource.fulfilled(notes, 'request-id', file));

    expect(state.items.map((s) => s.id)).toEqual(['s2', 's1']);
    expect(state.version).toBe(2);
  });

  it('removes a deleted document', () => {
    const state = reducer(withState({ items: [faq, notes], loaded: true }), deleteSource.fulfilled('s1', 'request-id', 's1'));

    expect(state.items.map((s) => s.id)).toEqual(['s2']);
    expect(state.version).toBe(1);
  });

  it('replaces a re-indexed document with the new version of it', () => {
    const queued = { ...faq, status: 'pending' as const, chunkCount: 0 };

    const state = reducer(withState({ items: [faq, notes], loaded: true }), reindexSource.fulfilled(queued, 'request-id', 's1'));

    expect(state.items[0].status).toBe('pending');
    expect(state.items).toHaveLength(2);
  });

  it('wipes everything on logout and when the session ends', () => {
    const populated = withState({ items: [faq], loaded: true, error: 'x', version: 4 });

    expect(reducer(populated, logout.fulfilled(undefined, 'request-id'))).toEqual(initial);
    expect(reducer(populated, sessionEnded())).toEqual(initial);
  });
});