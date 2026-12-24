// The lookbehind starts the local part only where a run of its characters
// starts: without it, a long run with no `@` is read again from every position.
const EMAIL = /(?<![^\s@<>"'])[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+/g;
const CREDENTIAL_PAIR = /(key|token|secret|password|authorization)=[^\s&]+/gi;
const BEARER = /Bearer\s+[A-Za-z0-9._~+/=-]+/g;

export const redactSecrets = (text: string): string =>
  text
    .replace(EMAIL, "[email]")
    .replace(CREDENTIAL_PAIR, "$1=[redacted]")
    .replace(BEARER, "Bearer [redacted]");
