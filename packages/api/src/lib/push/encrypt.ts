import { concatBytes, fromBase64Url, utf8 } from "./encoding";

/** The record size written in the header. One record always holds the whole message. */
const RECORD_SIZE = 4096;
const SALT_BYTES = 16;
const PUBLIC_KEY_BYTES = 65;
const AUTH_SECRET_BYTES = 16;
const TAG_BYTES = 16;
/** salt (16) + record size (4) + key id length (1) + key id (65). */
const HEADER_BYTES = SALT_BYTES + 4 + 1 + PUBLIC_KEY_BYTES;
/** Push services accept at most 4096 bytes of body. */
const MAX_BODY_BYTES = 4096;

/**
 * The largest plaintext {@link encryptPushPayload} accepts, in bytes: what fits
 * a 4096-byte push body after the header, the padding delimiter and the tag.
 */
export const MAX_PUSH_PAYLOAD_BYTES =
  MAX_BODY_BYTES - HEADER_BYTES - 1 - TAG_BYTES;

/** The keys a browser hands out in `PushSubscription.toJSON().keys`. */
export interface PushSubscriptionKeys {
  /** The 16-byte authentication secret, base64url. */
  auth: string;
  /** The browser's P-256 public key, uncompressed, base64url. */
  p256dh: string;
}

/** Fixed sender values, for test vectors only: real messages use fresh ones. */
export interface PushEncryptionSeed {
  /** The sender's ephemeral ECDH key pair. */
  keyPair: CryptoKeyPair;
  salt: Uint8Array<ArrayBuffer>;
}

/** Imports the browser's public key; Web Crypto rejects points off the curve. */
export const importPushReceiverKey = async (
  p256dh: string,
): Promise<CryptoKey> => {
  const raw = fromBase64Url(p256dh);
  if (raw.byteLength !== PUBLIC_KEY_BYTES || raw[0] !== 0x04) {
    throw new TypeError("p256dh is not an uncompressed P-256 public key.");
  }

  return await crypto.subtle.importKey(
    "raw",
    raw,
    { name: "ECDH", namedCurve: "P-256" },
    true,
    [],
  );
};

const hkdf = async (
  salt: Uint8Array<ArrayBuffer>,
  ikm: ArrayBuffer | Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  bytes: number,
): Promise<Uint8Array<ArrayBuffer>> => {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, [
    "deriveBits",
  ]);

  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { hash: "SHA-256", info, name: "HKDF", salt },
      key,
      bytes * 8,
    ),
  );
};

const newSeed = async (): Promise<PushEncryptionSeed> => ({
  keyPair: await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  ),
  salt: crypto.getRandomValues(new Uint8Array(SALT_BYTES)),
});

/**
 * Encrypts a push message for one browser with the `aes128gcm` content coding
 * (RFC 8291 over RFC 8188): a fresh ECDH key pair and salt per message, one
 * record. Returns the request body to POST with `Content-Encoding: aes128gcm`.
 * Web Crypto only, so it runs on Bun, Node and Cloudflare Workers.
 *
 * @throws `TypeError` when the keys are malformed or the payload is larger
 * than {@link MAX_PUSH_PAYLOAD_BYTES}.
 */
export const encryptPushPayload = async ({
  keys,
  payload,
  seed,
}: {
  keys: PushSubscriptionKeys;
  payload: string | Uint8Array<ArrayBuffer>;
  seed?: PushEncryptionSeed;
}): Promise<Uint8Array<ArrayBuffer>> => {
  const plaintext = typeof payload === "string" ? utf8(payload) : payload;
  if (plaintext.byteLength > MAX_PUSH_PAYLOAD_BYTES) {
    throw new TypeError(
      `Push payloads are limited to ${MAX_PUSH_PAYLOAD_BYTES} bytes.`,
    );
  }
  const authSecret = fromBase64Url(keys.auth);
  if (authSecret.byteLength !== AUTH_SECRET_BYTES) {
    throw new TypeError("auth is not a 16-byte secret.");
  }

  const receiverKey = await importPushReceiverKey(keys.p256dh);
  const receiverPublic = fromBase64Url(keys.p256dh);
  const { keyPair, salt } = seed ?? (await newSeed());
  const senderPublic = new Uint8Array(
    await crypto.subtle.exportKey("raw", keyPair.publicKey),
  );

  const ecdhSecret = await crypto.subtle.deriveBits(
    { name: "ECDH", public: receiverKey },
    keyPair.privateKey,
    256,
  );
  const ikm = await hkdf(
    authSecret,
    ecdhSecret,
    concatBytes(utf8("WebPush: info\0"), receiverPublic, senderPublic),
    32,
  );
  const [cek, nonce] = await Promise.all([
    hkdf(salt, ikm, utf8("Content-Encoding: aes128gcm\0"), 16),
    hkdf(salt, ikm, utf8("Content-Encoding: nonce\0"), 12),
  ]);

  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, [
    "encrypt",
  ]);
  // The single, last record ends with the 0x02 padding delimiter.
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { iv: nonce, name: "AES-GCM", tagLength: TAG_BYTES * 8 },
      aesKey,
      concatBytes(plaintext, new Uint8Array([0x02])),
    ),
  );

  const header = new Uint8Array(HEADER_BYTES);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(SALT_BYTES, RECORD_SIZE);
  header[SALT_BYTES + 4] = PUBLIC_KEY_BYTES;
  header.set(senderPublic, SALT_BYTES + 5);

  return concatBytes(header, ciphertext);
};
