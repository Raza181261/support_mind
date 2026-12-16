import { redis } from '../../config/redis';

// "Only the first caller gets true." If Redis is down we answer true: a duplicate alert is
// better than a missed one.
export async function claimOnce(key: string, ttlSeconds: number): Promise<boolean> {
  try {
    return (await redis.set(key, '1', 'EX', ttlSeconds, 'NX')) === 'OK';
  } catch (error) {
    console.error('[automation] could not check for duplicates:', (error as Error).message);
    return true;
  }
}

export async function release(key: string): Promise<void> {
  try {
    await redis.del(key);
  } catch {
    // the key expires by itself
  }
}