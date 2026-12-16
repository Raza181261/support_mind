import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { env } from '../../config/env';
import { AutomationError, isAutomationConfigured, postToAutomation } from './automation.client';

const reply = (status = 200) => ({ ok: status < 400, status }) as unknown as Response;

function stubFetch(response: Response | Error) {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  env.automationBaseUrl = 'http://n8n.test/webhook/';
  env.automationToken = 'secret-token';
});
afterEach(() => {
  vi.unstubAllGlobals();
  env.automationBaseUrl = '';
  env.automationToken = '';
});

describe('postToAutomation (unit)', () => {
  it('sends each kind to its own webhook, with the shared token and a JSON body', async () => {
    const fetchMock = stubFetch(reply());

    await postToAutomation('ticket-escalated', { a: 1 });
    await postToAutomation('daily-summary', { b: 2 });

    const [first, second] = fetchMock.mock.calls as unknown as Array<[string, RequestInit]>;
    expect(first[0]).toBe('http://n8n.test/webhook/supportmind-ticket-escalated');
    expect(second[0]).toBe('http://n8n.test/webhook/supportmind-daily-summary');
    expect(first[1].headers).toMatchObject({ 'X-SupportMind-Token': 'secret-token', 'Content-Type': 'application/json' });
    expect(JSON.parse(first[1].body as string)).toEqual({ a: 1 });
  });

  it('treats a busy, broken or unreachable n8n as worth retrying', async () => {
    for (const status of [429, 500, 502, 503]) {
      stubFetch(reply(status));
      const error = await postToAutomation('ticket-escalated', {}).catch((e) => e);
      expect(error, String(status)).toBeInstanceOf(AutomationError);
      expect(error.retryable, String(status)).toBe(true);
    }
    stubFetch(new TypeError('fetch failed'));
    await expect(postToAutomation('ticket-escalated', {})).rejects.toMatchObject({ retryable: true });
  });

  it('does not retry what retrying cannot fix, and says why', async () => {
    for (const status of [400, 401, 403, 404]) {
      stubFetch(reply(status));
      const error = await postToAutomation('ticket-escalated', {}).catch((e) => e);
      expect(error.retryable, String(status)).toBe(false);
    }
    stubFetch(reply(403));
    await expect(postToAutomation('ticket-escalated', {})).rejects.toThrow(/token/);
    stubFetch(reply(404));
    await expect(postToAutomation('ticket-escalated', {})).rejects.toThrow(/published/);
  });

  it('refuses to run when it is not configured, without calling the network', async () => {
    const fetchMock = stubFetch(reply());
    env.automationToken = '';

    expect(isAutomationConfigured()).toBe(false);
    await expect(postToAutomation('ticket-escalated', {})).rejects.toMatchObject({ retryable: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});