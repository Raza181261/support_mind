// Short codes only: they travel in the address bar, and the frontend turns them into sentences
export type OAuthErrorCode =
  | 'access_denied'
  | 'invalid_state'
  | 'exchange_failed'
  | 'invalid_token'
  | 'email_not_verified'
  | 'not_linked'
  | 'email_in_use'
  | 'already_linked'
  | 'unavailable';

export class OAuthError extends Error {
  constructor(public code: OAuthErrorCode) {
    super(code);
    this.name = 'OAuthError';
  }
}