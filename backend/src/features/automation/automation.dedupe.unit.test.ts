import { describe, it, expect, vi, beforeEach } from 'vitest';
import { redis } from '../../config/redis';
import { claimOnce, release } from './automation.dedupe';

vi.mock('../../config/redis', () => ({ redis: { set: vi.fn(), del: vi.fn() } }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('claimOnce (unit)', () => {
  it('lets only the first caller through', async () => {
    vi.mocked(redis.set).mockResolvedValueOnce('OK').mockResolvedValueOnce(null);

    expect(await claimOnce('key', 60)).toBe(true);
    expect(await claimOnce('key', 60)).toBe(false);
    expect(redis.set).toHaveBeenCalledWith('key', '1', 'EX', 60, 'NX');
  });

  it('lets the caller through when Redis is down, and never throws on release', async () => {
    vi.mocked(redis.set).mockRejectedValue(new Error('Redis down'));
    vi.mocked(redis.del).mockRejectedValue(new Error('Redis down'));

    expect(await claimOnce('key', 60)).toBe(true);
    await expect(release('key')).resolves.toBeUndefined();
  });
});