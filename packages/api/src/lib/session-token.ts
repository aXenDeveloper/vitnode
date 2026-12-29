const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");

/** Random bytes as hex, for a token stored only as {@link hashSessionToken}. */
export const createRandomToken = (byteLength = 32): string =>
  toHex(crypto.getRandomValues(new Uint8Array(byteLength)));

/**
 * The stored form of a session token: SHA-256, lowercase hex.
 *
 * A session cookie carries the token; the row holds only this. Both session
 * models write and look up rows through it, so the two cannot disagree about
 * what a stored token looks like. Web Crypto, hence async - there is no
 * synchronous digest in this runtime.
 */
export const hashSessionToken = async (token: string): Promise<string> => {
  const data = new TextEncoder().encode(token);

  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", data)));
};
