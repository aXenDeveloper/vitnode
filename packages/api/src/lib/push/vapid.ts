import { fromBase64Url, toBase64Url, utf8 } from "./encoding";

/**
 * A VAPID key pair (RFC 8292) in the format every web push tool prints: the
 * uncompressed P-256 public key (65 bytes) and the private scalar (32 bytes),
 * both base64url.
 */
export interface VapidKeyStrings {
  privateKey: string;
  publicKey: string;
}

/** An imported VAPID key pair, ready to sign. */
export interface VapidKeys {
  /** The public key as browsers take it: `applicationServerKey`. */
  publicKey: string;
  signingKey: CryptoKey;
}

/** JWTs are valid for 12 hours; push services refuse more than 24. */
const VAPID_TOKEN_TTL_SECONDS = 12 * 60 * 60;

const ECDSA = { name: "ECDSA", namedCurve: "P-256" } as const;
const ES256 = { hash: "SHA-256", name: "ECDSA" } as const;

/** Generates a new VAPID key pair with Web Crypto. */
export const generateVapidKeys = async (): Promise<VapidKeyStrings> => {
  const pair = await crypto.subtle.generateKey(ECDSA, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const publicKey = new Uint8Array(
    await crypto.subtle.exportKey("raw", pair.publicKey),
  );
  if (!jwk.d) throw new Error("Web Crypto exported no private key.");

  return { privateKey: jwk.d, publicKey: toBase64Url(publicKey) };
};

/**
 * Imports a key pair and checks that its halves belong together, so a typo in
 * one environment variable fails here instead of at every push service.
 *
 * @throws `TypeError` when a key is malformed or the halves do not match.
 */
export const importVapidKeys = async ({
  privateKey,
  publicKey,
}: VapidKeyStrings): Promise<VapidKeys> => {
  const raw = fromBase64Url(publicKey);
  if (raw.byteLength !== 65 || raw[0] !== 0x04) {
    throw new TypeError(
      "The VAPID public key must be an uncompressed P-256 point (65 bytes, base64url).",
    );
  }
  if (fromBase64Url(privateKey).byteLength !== 32) {
    throw new TypeError(
      "The VAPID private key must be a P-256 private key (32 bytes, base64url).",
    );
  }

  const jwk: JsonWebKey = {
    crv: "P-256",
    d: privateKey,
    ext: false,
    kty: "EC",
    x: toBase64Url(raw.subarray(1, 33)),
    y: toBase64Url(raw.subarray(33)),
  };
  const mismatch = new TypeError(
    "The VAPID public and private keys do not match.",
  );
  // Some runtimes check the pair on import, the rest by the signature below.
  const [signingKey, verifyKey] = await Promise.all([
    crypto.subtle.importKey("jwk", jwk, ECDSA, false, ["sign"]).catch(() => {
      throw mismatch;
    }),
    crypto.subtle.importKey("raw", raw, ECDSA, false, ["verify"]),
  ]);
  const probe = utf8("vapid key check");
  const matches = await crypto.subtle.verify(
    ES256,
    verifyKey,
    await crypto.subtle.sign(ES256, signingKey, probe),
    probe,
  );
  if (!matches) throw mismatch;

  return { publicKey, signingKey };
};

const encodeJson = (value: object): string =>
  toBase64Url(utf8(JSON.stringify(value)));

/**
 * The `Authorization` header for one push service (RFC 8292): an ES256 JWT for
 * the endpoint's origin, with `subject` as the contact, and the public key.
 */
export const createVapidAuthorization = async ({
  audience,
  keys,
  now = Date.now(),
  subject,
}: {
  /** The push service origin, e.g. `https://fcm.googleapis.com`. */
  audience: string;
  keys: VapidKeys;
  now?: number;
  /** A `mailto:` or `https:` contact for the push service operator. */
  subject: string;
}): Promise<string> => {
  const unsigned = `${encodeJson({ alg: "ES256", typ: "JWT" })}.${encodeJson({
    aud: audience,
    exp: Math.floor(now / 1000) + VAPID_TOKEN_TTL_SECONDS,
    sub: subject,
  })}`;
  const signature = new Uint8Array(
    await crypto.subtle.sign(ES256, keys.signingKey, utf8(unsigned)),
  );

  return `vapid t=${unsigned}.${toBase64Url(signature)}, k=${keys.publicKey}`;
};
