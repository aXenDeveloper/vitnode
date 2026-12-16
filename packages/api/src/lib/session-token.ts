/** 32 random bytes as hex, for a one-time token stored only as {@link hashSessionToken}. */
export const createRandomToken = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));

  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
};

/**
 * The stored form of a session token: SHA-256, lowercase hex.
 *
 * A session cookie carries the token; the row holds only this. Both session
 * models write and look up rows through it, so the two cannot disagree about
 * what a stored token looks like. Web Crypto, hence async - there is no
 * synchronous digest in this runtime.
 */
export const hashSessionToken = async (token: string): Promise<string> => {
  const encoder = new TextEncoder();
  const data = encoder.encode(token);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(hashBuffer);

  let result = "";
  for (const byte of bytes) {
    result += byte.toString(16).padStart(2, "0");
  }

  return result;
};
