import { createHash, randomBytes } from 'crypto';

// Unguessable random text, safe to put in a URL
export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');

// RFC 7636: the challenge is the SHA-256 hash of the verifier, written in base64url.
// Google gets the hash now, and the verifier only when we trade the code. Only we know the verifier.
export const challengeFor = (verifier: string): string => createHash('sha256').update(verifier).digest('base64url');