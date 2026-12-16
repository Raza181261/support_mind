import { describe, it, expect, vi } from 'vitest';
import { admin } from '../../tests/fixtures';
import { mockFetch } from '../../tests/mockFetch';
import { ApiError, apiFetch, refreshSession, setUnauthorizedHandler } from './api';
import { getAccessToken, setAccessToken } from './tokenStore';

const refreshReply = { body: { user: admin, accessToken: 'new-token' } };

describe('apiFetch (unit)', () => {
  it('sends the token, a JSON body and cookies, and returns the JSON answer', async () => {
    setAccessToken('tok');
    const fetchMock = mockFetch({ 'POST /api/things': { status: 201, body: { ok: true } } });

    const result = await apiFetch('/api/things', { method: 'POST', body: { name: 'x' } });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://localhost:5000/api/things');
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'include',
      headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
    });
    expect(JSON.parse(init!.body as string)).toEqual({ name: 'x' });
    expect(result).toEqual({ ok: true });
  });

  it('returns null for an empty (204) answer', async () => {
    mockFetch({ 'DELETE /api/things/1': { status: 204 } });

    expect(await apiFetch('/api/things/1', { method: 'DELETE' })).toBeNull();
  });

  it('turns an error answer into an ApiError with the server message', async () => {
    mockFetch({ 'GET /api/things': { status: 409, body: { message: 'Email is already registered' } } });

    const error = await apiFetch('/api/things').catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, message: 'Email is already registered' });
  });

  it('joins validation messages into one readable sentence', async () => {
    mockFetch({
      'POST /api/things': {
        status: 400,
        body: {
          message: 'Validation failed',
          errors: [
            { field: 'email', message: 'Invalid email address' },
            { field: 'password', message: 'Password is too short' },
          ],
        },
      },
    });

    await expect(apiFetch('/api/things', { method: 'POST', body: {} })).rejects.toMatchObject({
      message: 'Invalid email address. Password is too short',
    });
  });

  it('refreshes once on a 401 and retries with the new token', async () => {
    setAccessToken('old-token');
    let calls = 0;
    const fetchMock = mockFetch({
      'GET /api/things': ({ headers }) =>
        ++calls === 1
          ? { status: 401, body: { message: 'Invalid or expired token' } }
          : { body: { sentWith: headers.Authorization } },
      'POST /api/auth/refresh': refreshReply,
    });

    const result = await apiFetch<{ sentWith: string }>('/api/things');

    expect(result.sentWith).toBe('Bearer new-token');
    expect(getAccessToken()).toBe('new-token');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not refresh when retryOn401 is off', async () => {
    const fetchMock = mockFetch({ 'GET /api/things': { status: 401, body: { message: 'nope' } } });

    await expect(apiFetch('/api/things', { retryOn401: false })).rejects.toMatchObject({ status: 401 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends no token and never refreshes for public requests', async () => {
    setAccessToken('tok');
    const fetchMock = mockFetch({ 'GET /api/public': { status: 401, body: { message: 'nope' } } });

    await expect(apiFetch('/api/public', { auth: false })).rejects.toMatchObject({ status: 401 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0][1]!.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('tells the app the session is over when refreshing fails', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    mockFetch({
      'GET /api/things': { status: 401, body: { message: 'expired' } },
      'POST /api/auth/refresh': { status: 401, body: { message: 'Refresh token missing' } },
    });

    await expect(apiFetch('/api/things')).rejects.toMatchObject({ status: 401 });

    expect(handler).toHaveBeenCalledOnce();
  });

    it('sends a FormData body as it is, without a JSON content type', async () => {
    const fetchMock = mockFetch({ 'POST /api/upload': { status: 202, body: { ok: true } } });
    const form = new FormData();
    form.append('file', new File(['hello'], 'a.txt'));

    await apiFetch('/api/upload', { method: 'POST', body: form });

    const init = fetchMock.mock.calls[0][1]!;
    expect(init.body).toBe(form);
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
  });
});

describe('refreshSession (unit)', () => {
  it('sends only one request when called several times at once', async () => {
    const fetchMock = mockFetch({ 'POST /api/auth/refresh': refreshReply });

    await Promise.all([refreshSession(), refreshSession(), refreshSession()]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('saves the new access token and returns the user', async () => {
    mockFetch({ 'POST /api/auth/refresh': refreshReply });

    const result = await refreshSession();

    expect(result.user).toEqual(admin);
    expect(getAccessToken()).toBe('new-token');
  });
});