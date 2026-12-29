import type { Context } from "hono";

import { ensureServerSecret, readServerSecret } from "@/lib/server-secret";

const KEY_NAME = "secret_box_v1";
const VERSION = "v1";
const IV_BYTES = 12;
const KEY_BYTES = 32;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const keys = new Map<string, Promise<CryptoKey>>();

const importKey = async (secret: string): Promise<CryptoKey> => {
  let key = keys.get(secret);
  if (!key) {
    key = crypto.subtle.importKey(
      "raw",
      Buffer.from(secret, "base64"),
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    );
    keys.set(secret, key);
  }

  return await key;
};

/**
 * The key behind {@link sealSecret} and {@link openSecret}, for
 * {@link openWithKey} inside a transaction: the first use reads the database
 * on a connection of its own, so load it before the transaction starts.
 */
export const loadSecretBoxKey = async (c: Context): Promise<CryptoKey> =>
  await importKey(await ensureServerSecret(c.get("db"), KEY_NAME));

/**
 * The same key as the database has it right now, or `null` when it is missing
 * or unusable. Unlike {@link loadSecretBoxKey} it never creates one and trusts
 * no cached value, and `db` may be an open transaction.
 */
export const readSecretBoxKey = async (
  db: Parameters<typeof readServerSecret>[0],
): Promise<CryptoKey | null> => {
  const secret = await readServerSecret(db, KEY_NAME);
  if (!secret || Buffer.from(secret, "base64").length !== KEY_BYTES) {
    return null;
  }

  return await importKey(secret);
};

/**
 * Thrown by {@link openSecret} when a sealed value is malformed, was tampered
 * with, or was sealed for another purpose. The message never includes the value.
 */
export class SecretBoxError extends Error {
  constructor() {
    super("The sealed secret could not be opened.");
    this.name = "SecretBoxError";
  }
}

/**
 * Encrypts a secret the server must read back later (a TOTP secret, a webhook
 * signing secret) with AES-256-GCM under a key kept in `core_secrets`.
 *
 * `purpose` (e.g. `"mfa:42"`, `"webhook:7"`) is bound as additional
 * authenticated data: the result only opens with the same purpose.
 *
 * @returns `v1.<iv>.<ciphertext>` in base64url, safe to store in a text column.
 * @example
 * const sealed = await sealSecret(c, `mfa:${user.id}`, base32Secret);
 */
export const sealSecret = async (
  c: Context,
  purpose: string,
  plain: string,
): Promise<string> =>
  await sealWithKey(await loadSecretBoxKey(c), purpose, plain);

export const sealWithKey = async (
  key: CryptoKey,
  purpose: string,
  plain: string,
): Promise<string> => {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const data = await crypto.subtle.encrypt(
    { additionalData: encoder.encode(purpose), iv, name: "AES-GCM" },
    key,
    encoder.encode(plain),
  );

  return [
    VERSION,
    Buffer.from(iv).toString("base64url"),
    Buffer.from(data).toString("base64url"),
  ].join(".");
};

/**
 * Decrypts a value from {@link sealSecret}.
 *
 * @throws {SecretBoxError} when the value is malformed, tampered with or was
 * sealed for another `purpose`.
 */
export const openSecret = async (
  c: Context,
  purpose: string,
  sealed: string,
): Promise<string> =>
  await openWithKey(await loadSecretBoxKey(c), purpose, sealed);

export const openWithKey = async (
  key: CryptoKey,
  purpose: string,
  sealed: string,
): Promise<string> => {
  const [version, iv, data, extra] = sealed.split(".");
  if (version !== VERSION || !iv || !data || extra !== undefined) {
    throw new SecretBoxError();
  }

  try {
    const plain = await crypto.subtle.decrypt(
      {
        additionalData: encoder.encode(purpose),
        iv: Buffer.from(iv, "base64url"),
        name: "AES-GCM",
      },
      key,
      Buffer.from(data, "base64url"),
    );

    return decoder.decode(plain);
  } catch {
    throw new SecretBoxError();
  }
};
