import type { Express } from 'express';
import { env } from './env';

// Behind Nginx every request would look like it comes from Nginx. With TRUST_PROXY=1, Express reads the
// real client address from X-Forwarded-For: the entry our own proxy added, never one the client forged.
export function configureProxy(app: Express): void {
  app.set('trust proxy', env.trustProxy > 0 ? env.trustProxy : false);
}