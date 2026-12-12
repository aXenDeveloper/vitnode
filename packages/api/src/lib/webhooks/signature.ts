const SECRET_PREFIX = "whsec_";
const SECRET_BYTES = 32;

const encoder = new TextEncoder();

const toBase64 = (bytes: Uint8Array): string => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);

  return btoa(binary);
};

const fromBase64 = (value: string): Uint8Array<ArrayBuffer> => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
};

/**
 * A new signing secret in the Standard Webhooks format: `whsec_` and 32
 * random bytes in base64. Show it to the admin once; store it sealed.
 */
export const generateWebhookSecret = (): string =>
  `${SECRET_PREFIX}${toBase64(crypto.getRandomValues(new Uint8Array(SECRET_BYTES)))}`;

/**
 * One `webhook-signature` entry as the Standard Webhooks spec defines it:
 * `v1,` and the base64 HMAC-SHA256 of `${id}.${timestamp}.${body}`, keyed with
 * the secret's bytes (the part after `whsec_`, base64-decoded). Web Crypto
 * only, so it runs on Bun, Node and Cloudflare Workers.
 */
export const signWebhookPayload = async ({
  body,
  id,
  secret,
  timestamp,
}: {
  /** The exact request body. */
  body: string;
  /** The `webhook-id` header. */
  id: string;
  /** `whsec_...` */
  secret: string;
  /** The `webhook-timestamp` header: seconds since the Unix epoch. */
  timestamp: number;
}): Promise<string> => {
  const key = await crypto.subtle.importKey(
    "raw",
    fromBase64(
      secret.startsWith(SECRET_PREFIX)
        ? secret.slice(SECRET_PREFIX.length)
        : secret,
    ),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${id}.${String(timestamp)}.${body}`),
  );

  return `v1,${toBase64(new Uint8Array(signature))}`;
};
