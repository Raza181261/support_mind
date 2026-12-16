import type { AccessTokenPayload } from '../../features/auth/auth.types';

declare global {
  namespace Express {
    interface Request {
      auth?: AccessTokenPayload;
    }
  }
}