import type { Context } from "hono";

import { ensureServerSecret } from "@/lib/server-secret";

const KEY_NAME = "secret_box_v1";
const VERSION = "v1";
const IV_BYTES = 12;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const toBase64Url = (bytes: Uint8Array): string => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);

  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
};

const fromBase64 = (value: string): Uint8Array<ArrayBuffer> => {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized.padEnd(
    normalized.length + ((4 - (normalized.length % 4)) % 4),
    "=",
  );
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
};

const keys = new Map<string, Promise<CryptoKey>>();

const loadKey = async (c: Context): Promise<CryptoKey> => {
  const secret = await ensureServerSecret(c.get("db"), KEY_NAME);
  let key = keys.get(secret);
  if (!key) {
    key = crypto.subtle.importKey("raw", fromBase64(secret), "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
    keys.set(secret, key);
  }

  return await key;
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
 * signing secret) with AES-256-GCM under a key kept in `core_secrets`. Runs on
 * Bun and Cloudflare Workers (Web Crypto only).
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
): Promise<string> => {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const data = await crypto.subtle.encrypt(
    { additionalData: encoder.encode(purpose), iv, name: "AES-GCM" },
    await loadKey(c),
    encoder.encode(plain),
  );

  return `${VERSION}.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(data))}`;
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
): Promise<string> => {
  const [version, iv, data, extra] = sealed.split(".");
  if (version !== VERSION || !iv || !data || extra !== undefined) {
    throw new SecretBoxError();
  }

  try {
    const plain = await crypto.subtle.decrypt(
      {
        additionalData: encoder.encode(purpose),
        iv: fromBase64(iv),
        name: "AES-GCM",
      },
      await loadKey(c),
      fromBase64(data),
    );

    return decoder.decode(plain);
  } catch {
    throw new SecretBoxError();
  }
};
