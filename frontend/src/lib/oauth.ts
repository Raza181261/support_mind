const MESSAGES: Record<string, string> = {
  access_denied: 'Google sign-in was cancelled.',
  invalid_state: 'That sign-in link expired or was already used. Please try again.',
  exchange_failed: 'Google did not accept the sign-in. Please try again.',
  invalid_token: 'We could not verify your Google sign-in. Please try again.',
  email_not_verified: 'Your Google email address is not verified, so we cannot use it.',
  not_linked:
    'No SupportMind account is connected to this Google account. Sign up with Google, or log in with your password and connect Google on the Account page.',
  email_in_use:
    'An account with this email already exists. Log in with your password, then connect Google on the Account page.',
  already_linked: 'That Google account is already connected to a different account.',
  unavailable: 'Google sign-in is temporarily unavailable. Please try again.',
};

// The address only carries a short code. We show OUR sentence for it, never the text from the address.
export function oauthErrorMessage(code: string | null): string | null {
  if (!code) return null;
  return MESSAGES[code] ?? 'Google sign-in failed. Please try again.';
}

export function readQueryParam(name: string): string | null {
  return new URLSearchParams(window.location.search).get(name);
}

// Removes the query string, so a refresh does not show the same message again
export function clearQuery(): void {
  window.history.replaceState(null, '', window.location.pathname);
}