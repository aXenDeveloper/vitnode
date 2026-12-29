import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { core_users_mfa_recovery_codes } from "@/database/mfa";
import {
  userMfaAppChangedEvent,
  userMfaDisabledEvent,
  userMfaEnabledEvent,
} from "@/events/users";
import { MFA_CHALLENGE_MAX_ATTEMPTS } from "@/models/mfa";
import {
  codeOf,
  createMfaSite,
  MFA_NOW,
  MFA_PASSWORD,
  type MfaSite,
  nextStep,
  type Rotated,
  wrongCodeOf,
} from "@/tests/mfa-site";

const password = MFA_PASSWORD;

/** Sets up an app of the signed-in member's own. */
const enroll = async ({ jsonOf, post }: MfaSite) => {
  const { secret } = await jsonOf<{ secret: string }>(
    200,
    await post("/mfa/totp/setup", { password }),
  );
  const { recoveryCodes } = await jsonOf<{ recoveryCodes: string[] }>(
    201,
    await post("/mfa/totp/enable", { code: codeOf(secret) }),
  );

  return { recoveryCodes, secret };
};
const changeApp = async ({ jsonOf, post }: MfaSite) => {
  const { secret } = await jsonOf<{ secret: string }>(
    200,
    await post("/mfa/totp/change"),
  );

  return {
    confirm: async (code = codeOf(secret)) =>
      (await post("/mfa/totp/change/confirm", { code })).status,
    secret,
  };
};
const turnOff = async ({ post }: MfaSite, code: string) =>
  (await post("/mfa/totp/disable", { code, password })).status;
const signInWith = async (h: MfaSite, code: string) =>
  (await h.prove(await h.challenge(), code)).status;

const signedInMember = async () => {
  const h = await createMfaSite({ imported: false });
  expect((await h.signIn()).status).toBe(201);

  return h;
};

beforeEach(() => {
  vi.useFakeTimers({ now: MFA_NOW, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

// Each test hashes real passwords several times, slowly on a busy machine.
describe("an authenticator of the member's own", { timeout: 20_000 }, () => {
  it("asks for its codes once the first one is confirmed", async () => {
    const h = await signedInMember();
    const { secret } = await h.jsonOf<{ secret: string }>(
      200,
      await h.post("/mfa/totp/setup", { password }),
    );
    const wrong = await h.post("/mfa/totp/enable", {
      code: wrongCodeOf(secret),
    });
    expect(wrong.status).toBe(400);
    expect((await h.signIn()).status).toBe(201);

    const { recoveryCodes } = await h.jsonOf<{ recoveryCodes: string[] }>(
      201,
      await h.post("/mfa/totp/enable", { code: codeOf(secret) }),
    );

    expect(recoveryCodes).toHaveLength(10);
    expect(h.emit).toHaveBeenCalledWith(userMfaEnabledEvent, {
      userId: h.userId,
    });
    expect((await h.challenge()).methods).toEqual(["totp", "recovery"]);
    // The code that confirmed it is spent.
    expect(await signInWith(h, codeOf(secret))).toBe(400);
    nextStep();
    expect(await signInWith(h, codeOf(secret))).toBe(201);
    expect(await signInWith(h, recoveryCodes[0] ?? "")).toBe(201);
  });

  it("is set up with the current password only", async () => {
    const h = await signedInMember();

    for (const body of [{}, { password: "Wrong123!" }]) {
      expect((await h.post("/mfa/totp/setup", body)).ok).toBe(false);
    }
    expect(h.factor()).toBeUndefined();
  });

  it("moves to another app with its first code, and keeps the recovery codes", async () => {
    const h = await signedInMember();
    const { recoveryCodes, secret } = await enroll(h);
    const next = await changeApp(h);

    expect(await next.confirm(wrongCodeOf(next.secret))).toBe(400);
    nextStep();
    expect(await signInWith(h, codeOf(secret))).toBe(201);
    expect(await next.confirm()).toBe(200);

    expect(h.emit).toHaveBeenCalledWith(userMfaAppChangedEvent, {
      userId: h.userId,
    });
    nextStep();
    expect(await signInWith(h, codeOf(secret))).toBe(400);
    expect(await signInWith(h, codeOf(next.secret))).toBe(201);
    expect(await signInWith(h, recoveryCodes[0] ?? "")).toBe(201);
  });

  it("drops the new app after five wrong codes, and keeps the current one", async () => {
    const h = await signedInMember();
    const { secret } = await enroll(h);
    const next = await changeApp(h);
    for (let tried = 0; tried < MFA_CHALLENGE_MAX_ATTEMPTS; tried++) {
      expect(await next.confirm(wrongCodeOf(next.secret))).toBe(400);
    }

    expect(await next.confirm()).toBe(409);
    nextStep();
    expect(await signInWith(h, codeOf(secret))).toBe(201);
  });

  it("is turned off with one of its codes", async () => {
    const h = await signedInMember();
    const { secret } = await enroll(h);
    nextStep();

    expect(await turnOff(h, wrongCodeOf(secret))).toBe(400);
    expect(await turnOff(h, codeOf(secret))).toBe(200);

    expect(h.emit).toHaveBeenCalledWith(userMfaDisabledEvent, {
      source: "user",
      userId: h.userId,
    });
    expect(h.factor()).toBeUndefined();
    expect(h.rows(core_users_mfa_recovery_codes)).toEqual([]);
    expect((await h.signIn()).status).toBe(201);
  });
});

describe("what the account says about an imported authenticator", () => {
  it("stays empty for a member who never had one", async () => {
    const h = await signedInMember();
    const states: unknown[] = [];
    const note = () => states.push(h.account()?.mfaRotationState);

    await enroll(h);
    note();
    const next = await changeApp(h);
    expect(await next.confirm()).toBe(200);
    note();
    nextStep();
    expect(await turnOff(h, codeOf(next.secret))).toBe(200);
    note();
    await enroll(h);
    expect(await h.staffReset()).toBe(200);
    note();

    expect(states).toEqual([null, null, null, null]);
    expect(await h.state()).toBe("absent");
  });

  it("stays a rotation through a later change, until two-factor sign-in is turned off", async () => {
    const h = await createMfaSite();
    await h.jsonOf<Rotated>(201, await h.rotate(await h.startRotation()));

    const next = await changeApp(h);
    expect(await next.confirm()).toBe(200);
    expect(await h.state()).toBe("rotated");
    nextStep();
    expect(await turnOff(h, codeOf(next.secret))).toBe(200);

    expect(h.account()?.mfaRotationState).toBe("reset");
    expect(await h.state()).toBe("inconsistent");
  });

  it("stays a reset when the member sets up an app of their own", async () => {
    const h = await createMfaSite();
    expect(await h.staffReset()).toBe(200);
    expect((await h.signIn()).status).toBe(201);

    const { secret } = await enroll(h);

    expect(h.account()?.mfaRotationState).toBe("reset");
    expect(await h.state()).toBe("inconsistent");
    expect((await h.challenge()).methods).toEqual(["totp", "recovery"]);
    nextStep();
    expect(await signInWith(h, codeOf(secret))).toBe(201);
  });
});
