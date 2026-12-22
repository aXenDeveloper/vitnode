import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { Secret, TOTP } from "otpauth";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { EnvVariablesVitNode } from "@/middlewares/global.middleware";

import { core_users_mfa } from "@/database/mfa";
import { core_sessions_known_devices } from "@/database/sessions";
import { core_users } from "@/database/users";
import { sealSecret } from "@/lib/crypto/secret-box";
import { generateTotpSecret, TOTP_PERIOD_SECONDS } from "@/lib/mfa/totp";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { SESSION_AUTHORIZATION } from "@/tests/sessions";

import {
  consumeMfaChallenge,
  createMfaChallenge,
  MFA_CHALLENGE_MAX_ATTEMPTS,
  MFA_CHALLENGE_TTL_MS,
  mfaSecretPurpose,
  replaceRecoveryCodes,
} from "./mfa";

const USER_ID = 7;
const DEVICE = "device-a";
const OTHER_DEVICE = "device-b";

const harness = async () => {
  const secret = generateTotpSecret();
  const memory = createMemoryDb([
    [core_users, [{ authRevision: 0, id: USER_ID, password: "stored" }]],
    [
      core_sessions_known_devices,
      [DEVICE, OTHER_DEVICE].map((publicId, index) => ({
        id: index + 1,
        ipAddress: "203.0.113.7",
        lastSeen: new Date(),
        publicId,
        userAgent: "node",
      })),
    ],
  ]);
  const publish = vi.fn(async () => Promise.resolve());
  const cache = createTestCache();

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("core", {
      authorization: SESSION_AUTHORIZATION,
    } as unknown as EnvVariablesVitNode["core"]);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("cache", cache);
    c.set("ipAddress", "203.0.113.7");
    c.set("events", {
      emit: vi.fn(async () => Promise.resolve(undefined)),
    } as unknown as Context["var"]["events"]);
    c.set("notifications", {
      publish,
    } as unknown as Context["var"]["notifications"]);
    await next();
  });
  app.post("/seed", async c => {
    await c
      .get("db")
      .insert(core_users_mfa)
      .values({
        enabledAt: new Date(),
        totpSecret: await sealSecret(c, mfaSecretPurpose(USER_ID), secret),
        userId: USER_ID,
      });

    return c.json({ codes: await replaceRecoveryCodes(c.get("db"), USER_ID) });
  });
  app.post("/challenge", async c =>
    c.json(
      await createMfaChallenge(c, {
        admin: false,
        method: "password",
        userId: USER_ID,
      }),
    ),
  );
  app.post("/consume", async c =>
    c.json(
      await consumeMfaChallenge(
        c,
        await c.req.json<{ challengeToken: string; code: string }>(),
      ),
    ),
  );

  const cookie = (publicId: string) => ({
    cookie: `${SESSION_AUTHORIZATION.deviceCookieName}=${publicId}`,
  });
  const { codes } = (await (
    await app.request("/seed", { headers: cookie(DEVICE), method: "POST" })
  ).json()) as { codes: string[] };
  const challenge = async (publicId = DEVICE) =>
    (
      (await (
        await app.request("/challenge", {
          headers: cookie(publicId),
          method: "POST",
        })
      ).json()) as { challengeToken: string }
    ).challengeToken;
  const consume = async (
    challengeToken: string,
    code: string,
    publicId = DEVICE,
  ) =>
    (await (
      await app.request("/consume", {
        body: JSON.stringify({ challengeToken, code }),
        headers: { ...cookie(publicId), "content-type": "application/json" },
        method: "POST",
      })
    ).json()) as null | { recoveryCodesLeft: null | number; userId: number };
  const totpCode = (offsetSteps = 0) =>
    new TOTP({ secret: Secret.fromBase32(secret) }).generate({
      timestamp: Date.now() + offsetSteps * TOTP_PERIOD_SECONDS * 1000,
    });

  return { challenge, codes, consume, publish, totpCode };
};

afterEach(() => {
  vi.useRealTimers();
});

describe("sign-in challenges", () => {
  it("accept a correct code once, from the browser that started them", async () => {
    const h = await harness();
    const token = await h.challenge();
    const code = h.totpCode();

    expect(await h.consume(token, code)).toMatchObject({
      recoveryCodesLeft: null,
      userId: USER_ID,
    });
    expect(await h.consume(token, code)).toBeNull();
  });

  it("never accept the same authenticator code twice", async () => {
    const h = await harness();
    const code = h.totpCode();

    expect(await h.consume(await h.challenge(), code)).not.toBeNull();
    expect(await h.consume(await h.challenge(), code)).toBeNull();
  });

  it("refuse a token used from another browser", async () => {
    const h = await harness();
    const token = await h.challenge();

    expect(await h.consume(token, h.totpCode(), OTHER_DEVICE)).toBeNull();
  });

  it("are deleted after too many wrong codes", async () => {
    const h = await harness();
    const token = await h.challenge();

    for (let attempt = 0; attempt < MFA_CHALLENGE_MAX_ATTEMPTS; attempt++) {
      expect(await h.consume(token, "000000")).toBeNull();
    }
    expect(await h.consume(token, h.totpCode())).toBeNull();
  });

  it("expire", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const h = await harness();
    const token = await h.challenge();

    vi.setSystemTime(Date.now() + MFA_CHALLENGE_TTL_MS + 1);

    expect(await h.consume(token, h.totpCode())).toBeNull();
  });

  it("accept a recovery code once and tell the member how many are left", async () => {
    const h = await harness();
    const [code = ""] = h.codes;

    expect(await h.consume(await h.challenge(), code)).toMatchObject({
      recoveryCodesLeft: h.codes.length - 1,
    });
    expect(h.publish).toHaveBeenCalledOnce();
    expect(await h.consume(await h.challenge(), code)).toBeNull();
  });
});
