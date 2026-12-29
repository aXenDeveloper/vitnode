import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { Secret, TOTP } from "otpauth";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { EnvVariablesVitNode } from "@/middlewares/global.middleware";

import { core_user_account_holds } from "@/database/account-holds";
import {
  core_mfa_challenges,
  core_users_mfa,
  core_users_mfa_recovery_codes,
} from "@/database/mfa";
import { core_sessions_known_devices } from "@/database/sessions";
import { core_users } from "@/database/users";
import { userMfaRecoveryCodeUsedEvent } from "@/events/users";
import { insertAccountHold } from "@/lib/account-holds/holds";
import { sealSecret } from "@/lib/crypto/secret-box";
import { generateTotpSecret, TOTP_PERIOD_SECONDS } from "@/lib/mfa/totp";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { SESSION_AUTHORIZATION } from "@/tests/sessions";

import { DeviceModel } from "./device";
import {
  acceptMfaCode,
  consumeMfaChallenge,
  createMfaChallenge,
  MFA_ACCOUNT_MAX_ATTEMPTS,
  MFA_CHALLENGE_MAX_ATTEMPTS,
  MFA_CHALLENGE_TTL_MS,
  MFA_LOCK_MS,
  MfaLockedError,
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
  const emit = vi.fn(async () => Promise.resolve(undefined));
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
      emit,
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

  let task: ((c: Context) => Promise<unknown>) | undefined;
  app.post("/run", async c => {
    await task?.(c);

    return c.body(null, 204);
  });
  /** `acceptMfaCode` as a route calls it, its error included. */
  const accept = async <T>(code: string, apply: () => Promise<T>) => {
    const outcome = Promise.withResolvers<null | { result: T }>();
    task = async c => {
      await acceptMfaCode(c, { code, userId: USER_ID }, apply).then(
        outcome.resolve,
        outcome.reject,
      );
    };
    await app.request("/run", { method: "POST" });

    return await outcome.promise;
  };
  const placeHold = async () => {
    await memory.db.transaction(async tx =>
      insertAccountHold(tx as Context["var"]["db"], {
        actor: { type: "system" },
        reason: "security",
        userId: USER_ID,
      }),
    );
  };
  const spentCodes = () =>
    memory
      .rows(core_users_mfa_recovery_codes)
      .filter(({ usedAt }) => usedAt !== null).length;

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

  return {
    accept,
    challenge,
    codes,
    consume,
    emit,
    memory,
    placeHold,
    publish,
    spentCodes,
    totpCode,
  };
};

/** Runs `race` after the challenge was looked up and before its transaction. */
const beforeTheTransaction = (race: () => Promise<unknown>) => {
  const { getExistingDeviceId } = DeviceModel.prototype;
  vi.spyOn(DeviceModel.prototype, "getExistingDeviceId").mockImplementationOnce(
    async function (this: DeviceModel) {
      await race();

      return await getExistingDeviceId.call(this);
    },
  );
};

afterEach(() => {
  vi.restoreAllMocks();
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

/**
 * The memory database takes no row locks, so these cover what each commit order
 * leaves behind, not that PostgreSQL enforces the order. There, accepting a
 * code locks the account row, then the challenge, then the authenticator and
 * recovery code rows; a hold takes its advisory lock, the account row, then
 * deletes the challenges. The account row decides:
 *
 * - the hold commits first: the transaction sees the raised `authRevision` and
 *   spends nothing;
 * - the code commits first: code and challenge are spent, and creating the
 *   session locks the account once more and is refused by the hold.
 */
describe("a code and its challenge are spent together", () => {
  it.each([
    ["is active", async () => Promise.resolve()],
    [
      "is over again",
      async ({ memory }: Awaited<ReturnType<typeof harness>>) => {
        await memory.db
          .update(core_user_account_holds)
          .set({ releasedAt: new Date() });
      },
    ],
  ])(
    "spends neither when a hold got there first and %s",
    async (_, afterwards) => {
      const h = await harness();
      const token = await h.challenge();
      const authenticator = h.memory.rows(core_users_mfa);
      beforeTheTransaction(async () => {
        await h.placeHold();
        await afterwards(h);
      });

      expect(await h.consume(token, h.codes[0] ?? "")).toBeNull();
      expect(await h.consume(token, h.totpCode())).toBeNull();

      expect(h.spentCodes()).toBe(0);
      expect(h.memory.rows(core_users_mfa)).toEqual(authenticator);
      expect(h.publish).not.toHaveBeenCalled();
      expect(h.emit).not.toHaveBeenCalled();
    },
  );

  it("lets one of two attempts through, with one set of effects", async () => {
    const h = await harness();
    const token = await h.challenge();

    const results = await Promise.all(
      h.codes.slice(0, 2).map(async code => await h.consume(token, code)),
    );

    expect(results.filter(result => result !== null)).toHaveLength(1);
    expect(h.spentCodes()).toBe(1);
    expect(h.publish).toHaveBeenCalledOnce();
    expect(h.emit).toHaveBeenCalledOnce();
    expect(h.emit).toHaveBeenCalledWith(userMfaRecoveryCodeUsedEvent, {
      remaining: h.codes.length - 1,
      userId: USER_ID,
    });
  });

  it("does not look at the code of a challenge that is gone", async () => {
    const h = await harness();
    const token = await h.challenge();
    beforeTheTransaction(async () => {
      await h.memory.db.delete(core_mfa_challenges);
    });

    expect(await h.consume(token, h.codes[0] ?? "")).toBeNull();
    expect(h.spentCodes()).toBe(0);
  });

  it("gives the code back when what it was asked for fails", async () => {
    const h = await harness();
    const [recovery = ""] = h.codes;
    const totp = h.totpCode();
    const fail = async () => await Promise.reject(new Error("not today"));

    await expect(h.accept(recovery, fail)).rejects.toThrow("not today");
    await expect(h.accept(totp, fail)).rejects.toThrow("not today");
    expect(h.publish).not.toHaveBeenCalled();
    expect(h.emit).not.toHaveBeenCalled();

    const work = async () => await Promise.resolve("done");
    expect(await h.accept(recovery, work)).toEqual({ result: "done" });
    expect(await h.accept(totp, work)).toEqual({ result: "done" });
  });

  it("does nothing for a wrong code, and refuses an account on hold", async () => {
    const h = await harness();
    const apply = vi.fn(async () => await Promise.resolve());

    expect(await h.accept("000000", apply)).toBeNull();
    await h.placeHold();
    await expect(h.accept(h.codes[0] ?? "", apply)).rejects.toMatchObject({
      status: 403,
    });

    expect(apply).not.toHaveBeenCalled();
    expect(h.spentCodes()).toBe(0);
  });
});

describe("wrong codes", () => {
  it("are counted on the account and on the challenge", async () => {
    const h = await harness();
    const token = await h.challenge();

    await h.consume(token, "000000");
    await h.consume(token, "000000", OTHER_DEVICE);

    // The other browser never gets as far as trying the code.
    expect(h.memory.rows(core_users_mfa)[0]?.failedAttempts).toBe(1);
    expect(h.memory.rows(core_mfa_challenges)[0]?.attempts).toBe(2);
  });

  it("lock the authenticator, tell the member once and spare recovery codes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const h = await harness();
    const apply = async () => await Promise.resolve("done");

    for (let tried = 1; tried < MFA_ACCOUNT_MAX_ATTEMPTS; tried++) {
      expect(await h.accept("000000", apply)).toBeNull();
    }
    for (const code of ["000000", "000000", h.totpCode()]) {
      await expect(h.accept(code, apply)).rejects.toThrow(MfaLockedError);
    }

    expect(h.publish).toHaveBeenCalledOnce();
    expect(await h.accept(h.codes[0] ?? "", apply)).toEqual({ result: "done" });

    vi.setSystemTime(Date.now() + MFA_LOCK_MS);
    expect(await h.accept(h.totpCode(), apply)).toEqual({ result: "done" });
  });
});
