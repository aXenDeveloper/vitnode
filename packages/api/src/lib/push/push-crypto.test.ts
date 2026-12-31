import { describe, expect, it, vi } from "vitest";

import { fromBase64Url, toBase64Url, utf8 } from "./encoding";
import { encryptPushPayload, MAX_PUSH_PAYLOAD_BYTES } from "./encrypt";
import { isAllowedPushEndpoint, sendWebPush } from "./send";
import {
  createVapidAuthorization,
  generateVapidKeys,
  importVapidKeys,
} from "./vapid";

// RFC 8291, section 5 and appendix A.
const RFC = {
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  plaintext: "When I grow up, I want to be a watermelon",
  receiverPublic:
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  senderPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  senderPublic:
    "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  body:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml" +
    "mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT" +
    "pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

const senderKeyPair = async (): Promise<CryptoKeyPair> => {
  const raw = fromBase64Url(RFC.senderPublic);
  const jwk = {
    crv: "P-256",
    d: RFC.senderPrivate,
    kty: "EC",
    x: toBase64Url(raw.subarray(1, 33)),
    y: toBase64Url(raw.subarray(33)),
  };
  const algorithm = { name: "ECDH", namedCurve: "P-256" };

  return {
    privateKey: await crypto.subtle.importKey("jwk", jwk, algorithm, true, [
      "deriveBits",
    ]),
    publicKey: await crypto.subtle.importKey("raw", raw, algorithm, true, []),
  };
};

describe("encryptPushPayload", () => {
  it("matches the RFC 8291 test vector", async () => {
    const body = await encryptPushPayload({
      keys: { auth: RFC.auth, p256dh: RFC.receiverPublic },
      payload: RFC.plaintext,
      seed: { keyPair: await senderKeyPair(), salt: fromBase64Url(RFC.salt) },
    });

    expect(toBase64Url(body)).toBe(RFC.body);
  });

  it("uses a fresh key and salt for every message", async () => {
    const keys = { auth: RFC.auth, p256dh: RFC.receiverPublic };
    const [a, b] = await Promise.all([
      encryptPushPayload({ keys, payload: "x" }),
      encryptPushPayload({ keys, payload: "x" }),
    ]);

    expect(toBase64Url(a.subarray(0, 16))).not.toBe(
      toBase64Url(b.subarray(0, 16)),
    );
    expect(toBase64Url(a.subarray(21, 86))).not.toBe(
      toBase64Url(b.subarray(21, 86)),
    );
  });

  it.each<[string, { auth?: string; p256dh?: string; payload?: string }]>([
    [
      "a payload over the limit",
      { payload: "x".repeat(MAX_PUSH_PAYLOAD_BYTES + 1) },
    ],
    ["a short auth secret", { auth: "AAAA" }],
    ["a public key off the curve", { p256dh: `BA${"A".repeat(85)}` }],
  ])("rejects %s", async (_, override) => {
    await expect(
      encryptPushPayload({
        keys: {
          auth: override.auth ?? RFC.auth,
          p256dh: override.p256dh ?? RFC.receiverPublic,
        },
        payload: override.payload ?? "x",
      }),
    ).rejects.toThrow();
  });
});

describe("VAPID", () => {
  it("signs an ES256 token the public key verifies", async () => {
    const keys = await importVapidKeys(await generateVapidKeys());
    const header = await createVapidAuthorization({
      audience: "https://fcm.googleapis.com",
      keys,
      now: 1_700_000_000_000,
      subject: "mailto:admin@example.com",
    });

    const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(header) ?? [];
    const [head, claims, signature] = token.split(".");
    expect(key).toBe(keys.publicKey);
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toEqual({
      aud: "https://fcm.googleapis.com",
      exp: 1_700_000_000 + 12 * 60 * 60,
      sub: "mailto:admin@example.com",
    });

    const publicKey = await crypto.subtle.importKey(
      "raw",
      fromBase64Url(key),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    expect(
      await crypto.subtle.verify(
        { hash: "SHA-256", name: "ECDSA" },
        publicKey,
        fromBase64Url(signature),
        utf8(`${head}.${claims}`),
      ),
    ).toBe(true);
  });

  it("refuses a public key that does not match the private key", async () => {
    const [a, b] = await Promise.all([
      generateVapidKeys(),
      generateVapidKeys(),
    ]);

    await expect(
      importVapidKeys({ privateKey: a.privateKey, publicKey: b.publicKey }),
    ).rejects.toThrow(/do not match/);
  });
});

describe("push endpoints", () => {
  it.each([
    ["https://fcm.googleapis.com/fcm/send/abc", true],
    ["https://updates.push.services.mozilla.com/wpush/v2/abc", true],
    ["https://web.push.apple.com/abc", true],
    ["https://wns2-par02p.notify.windows.com/w/?token=abc", true],
    ["http://fcm.googleapis.com/fcm/send/abc", false],
    ["https://fcm.googleapis.com:8443/fcm/send/abc", false],
    ["https://evilfcm.googleapis.com.example.com/abc", false],
    ["https://localhost/abc", false],
    ["https://169.254.169.254/latest", false],
    ["not a url", false],
  ])("%s is allowed: %s", (endpoint, allowed) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(allowed);
  });

  it("never calls an endpoint outside the push services", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();

    await expect(
      sendWebPush({
        authorization: async () => await Promise.resolve("vapid"),
        fetch,
        payload: "x",
        target: {
          endpoint: "https://127.0.0.1/admin",
          keys: { auth: RFC.auth, p256dh: RFC.receiverPublic },
        },
        ttlSeconds: 60,
      }),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [201, "sent"],
    [404, "gone"],
    [307, "rejected"],
    [410, "gone"],
    [413, "rejected"],
    [429, "retry"],
    [503, "retry"],
  ])("maps a %i answer to %s", async (status, type) => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () => await Promise.resolve(new Response(null, { status })),
    );

    const outcome = await sendWebPush({
      authorization: async () => await Promise.resolve("vapid t=x, k=y"),
      fetch,
      payload: "x",
      target: {
        endpoint: "https://fcm.googleapis.com/fcm/send/abc",
        keys: { auth: RFC.auth, p256dh: RFC.receiverPublic },
      },
      topic: "topic",
      ttlSeconds: 60,
      urgency: "high",
    });

    expect(outcome).toEqual({ status, type });
    const [, init] = fetch.mock.calls[0];
    expect(init?.headers).toMatchObject({
      "content-encoding": "aes128gcm",
      topic: "topic",
      ttl: "60",
      urgency: "high",
    });
    // Workers throw on "error", which would fail every send.
    expect(init?.redirect).toBe("manual");
  });
});
