import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SignInMethod } from "@/models/user/complete-sign-in";

import { core_users_deletions } from "@/database/account-deletions";
import { core_user_account_holds } from "@/database/account-holds";
import { core_admin_permissions } from "@/database/admins";
import {
  core_mfa_challenges,
  core_users_mfa,
  core_users_mfa_recovery_codes,
} from "@/database/mfa";
import { core_users, core_users_forgot_password } from "@/database/users";
import {
  userMfaAppChangedEvent,
  userMfaRecoveryCodesRegeneratedEvent,
} from "@/events/users";
import { insertAccountHold } from "@/lib/account-holds/holds";
import {
  mfaAppChangedNotification,
  mfaLockedNotification,
} from "@/lib/notifications/core-types";
import {
  acceptMfaCode,
  MFA_ACCOUNT_MAX_ATTEMPTS,
  MFA_CHALLENGE_MAX_ATTEMPTS,
  MFA_ROTATION_TTL_MS,
} from "@/models/mfa";
import { ForgotPasswordTokenModel } from "@/models/password";
import { SessionModel } from "@/models/session";
import { SessionAdminModel } from "@/models/session-admin";
import {
  type Challenge,
  codeOf,
  createMfaSite,
  MFA_NOW,
  MFA_STEP,
  type MfaSite,
  nextStep,
  OLD_SEED,
  type Rotated,
  type Rotation,
  wrongCodeOf,
} from "@/tests/mfa-site";
import { SESSION_AUTHORIZATION } from "@/tests/sessions";

const RESET_TOKEN = "synthetic-reset-token";
const NO_SESSION = { admin: 0, cookies: [], user: 0 };
const USER_SESSION = {
  admin: 0,
  cookies: [SESSION_AUTHORIZATION.cookieName],
  user: 1,
};

const placeHold = async ({ db, userId }: MfaSite) => {
  await db.transaction(async tx =>
    insertAccountHold(tx as Context["var"]["db"], {
      actor: { type: "system" },
      reason: "security",
      userId,
    }),
  );
};
const scheduleDeletion = async ({ db, userId }: MfaSite) => {
  await db.insert(core_users_deletions).values({
    createdAt: MFA_NOW,
    erasedUserId: userId,
    scheduledAt: new Date(MFA_NOW.getTime() + 86_400_000),
    source: "user",
    userId,
  });
};
/** What each session model answers when it is asked for a session directly. */
const sessionModelAnswers = async ({ inRequest, userId }: MfaSite) => {
  const statuses: number[] = [];
  for (const Model of [SessionModel, SessionAdminModel]) {
    const { status } = await inRequest(
      async c => await new Model(c).createSessionByUserId(userId),
    );
    statuses.push(status);
  }

  return statuses;
};
const typesOf = (mock: MfaSite["publish"]) =>
  mock.mock.calls.map(([{ type }]) => type);

beforeEach(() => {
  vi.useFakeTimers({ now: MFA_NOW, toFake: ["Date"] });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("signing in with an imported authenticator", () => {
  it("starts a session only once a new one is confirmed", async () => {
    const h = await createMfaSite();

    const challenge = await h.challenge();
    expect(challenge.methods).toEqual(["totp"]);
    const imported = h.factor();

    const proven = await h.prove(challenge, codeOf(OLD_SEED));
    expect(proven.status).toBe(401);
    expect(proven.headers.get("cache-control")).toBe("no-store");
    const rotation = (await proven.json()) as Rotation;
    expect(rotation).toMatchObject({
      error: "mfa_rotation_required",
      expiresAt: new Date(
        MFA_NOW.getTime() + MFA_ROTATION_TTL_MS,
      ).toISOString(),
      // 20 random bytes, unlike the short imported seed.
      secret: expect.stringMatching(/^[A-Z2-7]{32}$/),
    });
    expect(h.factor()).toEqual({ ...imported, lastUsedStep: MFA_STEP });

    const wrong = await h.rotate(rotation, wrongCodeOf(rotation.secret));
    expect(wrong.status).toBe(400);
    const old = await h.rotate(rotation, codeOf(OLD_SEED));
    expect(old.status).toBe(400);

    expect(h.sessions()).toEqual(NO_SESSION);
    expect(await h.state()).toBe("rotation_required");
    expect(h.publish).not.toHaveBeenCalled();
    expect(h.emit).not.toHaveBeenCalled();

    const response = await h.rotate(rotation);
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const { recoveryCodes, signIn } = (await response.json()) as Rotated;
    expect(signIn).toEqual({ id: h.userId, status: "signed_in" });
    expect(new Set(recoveryCodes).size).toBe(10);
    expect(h.sessions()).toEqual(USER_SESSION);
    expect(await h.state()).toBe("rotated");
    expect(h.factor()).toMatchObject({ lastUsedStep: MFA_STEP });
    expect(h.rows(core_mfa_challenges)).toEqual([]);

    expect(typesOf(h.publish)).toEqual([mfaAppChangedNotification]);
    expect(h.emit.mock.calls).toEqual([
      [userMfaAppChangedEvent, { userId: h.userId }],
      [userMfaRecoveryCodesRegeneratedEvent, { userId: h.userId }],
    ]);
    // Nothing that leaves or stays on the server has a secret in the clear.
    const kept = JSON.stringify([
      h.rows(core_users_mfa),
      h.rows(core_users_mfa_recovery_codes),
      h.publish.mock.calls.map(([{ type: _, ...input }]) => ({
        ...input,
        tx: undefined,
      })),
      h.emit.mock.calls.map(([, payload]) => payload),
    ]);
    for (const secret of [OLD_SEED, rotation.secret, ...recoveryCodes]) {
      expect(kept).not.toContain(secret);
    }
  });

  it("is an ordinary two-factor sign-in from then on", async () => {
    const h = await createMfaSite();
    const rotation = await h.startRotation();
    const confirmed = codeOf(rotation.secret);
    const { recoveryCodes } = (await (
      await h.rotate(rotation, confirmed)
    ).json()) as Rotated;

    const challenge = await h.challenge();
    expect(challenge.methods).toEqual(["totp", "recovery"]);
    expect((await h.prove(challenge, confirmed)).status).toBe(400);
    nextStep();
    expect((await h.prove(challenge, codeOf(OLD_SEED))).status).toBe(400);
    expect((await h.prove(challenge, codeOf(rotation.secret))).status).toBe(
      201,
    );

    const [recovery = ""] = recoveryCodes;
    const spent = await h.prove(await h.challenge(), recovery);
    expect(await spent.json()).toMatchObject({ recoveryCodesLeft: 9 });
    expect((await h.prove(await h.challenge(), recovery)).status).toBe(400);
  });

  it("refuses a code the source accepted, and takes the next one", async () => {
    const h = await createMfaSite();
    const challenge = await h.challenge();

    expect((await h.prove(challenge, codeOf(OLD_SEED, -1))).status).toBe(400);
    expect((await h.prove(challenge, codeOf(OLD_SEED))).status).toBe(401);
    // Spent by now, also for another attempt.
    expect((await h.prove(await h.challenge(), codeOf(OLD_SEED))).status).toBe(
      400,
    );
    expect(h.sessions()).toEqual(NO_SESSION);
  });

  it.each<[SignInMethod, { passkeysCount: boolean }]>([
    ["sso", { passkeysCount: true }],
    ["passkey", { passkeysCount: true }],
    ["passkey", { passkeysCount: false }],
  ])("asks for it after %s too, with %o", async (method, policy) => {
    const h = await createMfaSite(policy);

    const response = await h.post("/primary", {
      admin: false,
      method,
      userId: h.userId,
    });
    expect(response.status).toBe(401);
    const challenge = (await response.json()) as Challenge;
    expect(challenge.methods).toEqual(["totp"]);
    const rotation = (await (
      await h.prove(challenge, codeOf(OLD_SEED))
    ).json()) as Rotation;
    expect(h.sessions()).toEqual(NO_SESSION);

    expect((await h.rotate(rotation)).status).toBe(201);
    expect(h.sessions()).toEqual(USER_SESSION);
  });

  it.each<SignInMethod>(["sign_up", "deletion_cancel"])(
    "has no way around it through %s",
    async method => {
      const h = await createMfaSite();

      const response = await h.post("/primary", {
        admin: false,
        method,
        userId: h.userId,
      });

      expect(response.status).toBe(403);
      expect(h.sessions()).toEqual(NO_SESSION);
      expect(h.rows(core_mfa_challenges)).toEqual([]);
    },
  );

  it("opens only the AdminCP for an AdminCP sign-in", async () => {
    const h = await createMfaSite({ admin: true });

    const response = await h.rotate(await h.startRotation());

    expect(await response.json()).toMatchObject({
      signIn: { status: "signed_in" },
    });
    expect(h.sessions()).toEqual({
      admin: 1,
      cookies: [SESSION_AUTHORIZATION.adminCookieName],
      user: 0,
    });
  });

  it("is refused by both session models until it is replaced", async () => {
    const h = await createMfaSite({ admin: true });

    expect(await sessionModelAnswers(h)).toEqual([403, 403]);
    expect(h.sessions()).toEqual(NO_SESSION);

    await h.rotate(await h.startRotation());
    expect(await sessionModelAnswers(h)).toEqual([200, 200]);
  });

  describe.each([
    ["is missing", async ({ db }: MfaSite) => await db.delete(core_users_mfa)],
    [
      "is switched off",
      async ({ db }: MfaSite) =>
        await db.update(core_users_mfa).set({ enabledAt: null }),
    ],
  ])("whose factor %s", (_, breakFactor) => {
    it.each<[SignInMethod, boolean, boolean]>([
      ["password", false, true],
      ["password", true, true],
      ["sso", false, true],
      ["passkey", false, true],
      ["passkey", false, false],
      ["passkey", true, true],
    ])(
      "starts nothing after %s (AdminCP: %s, passkeysCount: %s)",
      async (method, admin, passkeysCount) => {
        const h = await createMfaSite({ admin, passkeysCount });
        await breakFactor(h);

        const response =
          method === "password"
            ? await h.signIn()
            : await h.post("/primary", { admin, method, userId: h.userId });

        expect(response.status).toBe(403);
        expect(h.rows(core_mfa_challenges)).toEqual([]);
        expect(h.sessions()).toEqual(NO_SESSION);
      },
    );

    it("is refused by both session models and by a step already begun", async () => {
      const h = await createMfaSite({ admin: true });
      const challenge = await h.challenge();
      await breakFactor(h);

      expect((await h.prove(challenge, codeOf(OLD_SEED))).status).toBe(403);
      expect(await sessionModelAnswers(h)).toEqual([403, 403]);
      expect(h.sessions()).toEqual(NO_SESSION);
    });
  });

  it("never confirms anything but its replacement", async () => {
    const h = await createMfaSite();
    const apply = vi.fn(async () => await Promise.resolve("done"));

    const response = await h.inRequest(
      async c =>
        await acceptMfaCode(
          c,
          { code: codeOf(OLD_SEED), userId: h.userId },
          apply,
        ),
    );

    expect(await response.json()).toEqual({ value: null });
    expect(apply).not.toHaveBeenCalled();
  });
});

describe("wrong codes", () => {
  it("end the old step after five, and lock the account after ten", async () => {
    const h = await createMfaSite();
    const wrong = wrongCodeOf(OLD_SEED);
    const first = await h.challenge();
    for (let tried = 0; tried < MFA_CHALLENGE_MAX_ATTEMPTS; tried++) {
      expect((await h.prove(first, wrong)).status).toBe(400);
    }
    expect((await h.prove(first, codeOf(OLD_SEED))).status).toBe(400);

    const second = await h.challenge();
    for (
      let tried = MFA_CHALLENGE_MAX_ATTEMPTS + 1;
      tried < MFA_ACCOUNT_MAX_ATTEMPTS;
      tried++
    ) {
      expect((await h.prove(second, wrong)).status).toBe(400);
    }
    expect((await h.prove(second, wrong)).status).toBe(423);
    expect((await h.prove(second, codeOf(OLD_SEED))).status).toBe(423);

    expect(typesOf(h.publish)).toEqual([mfaLockedNotification]);
    expect(h.sessions()).toEqual(NO_SESSION);
    expect(await h.state()).toBe("rotation_required");
  });

  it("end the new step after five, and the old app starts another", async () => {
    const h = await createMfaSite();
    const rotation = await h.startRotation();
    const statuses: number[] = [];
    for (let tried = 0; tried < MFA_CHALLENGE_MAX_ATTEMPTS; tried++) {
      statuses.push(
        (await h.rotate(rotation, wrongCodeOf(rotation.secret))).status,
      );
    }

    expect(statuses).toEqual([400, 400, 400, 400, 409]);
    expect((await h.rotate(rotation)).status).toBe(409);
    expect(h.sessions()).toEqual(NO_SESSION);
    nextStep();
    expect((await h.rotate(await h.startRotation())).status).toBe(201);
  });
});

describe("a rotation that is interrupted", () => {
  const resetPassword = async (h: MfaSite) => {
    await h.db.insert(core_users_forgot_password).values({
      expiresAt: new Date(Date.now() + 60_000),
      ipAddress: "203.0.113.7",
      token: new ForgotPasswordTokenModel().hashResetToken(RESET_TOKEN),
      userId: h.userId,
    });
    const response = await h.post("/change-password", {
      password: "Another123!",
      token: RESET_TOKEN,
      userId: h.userId,
    });
    expect(response.status).toBe(201);
  };

  it.each<[string, number, boolean, (h: MfaSite) => unknown]>([
    ["a password reset", 409, false, resetPassword],
    ["a hold", 409, false, placeHold],
    [
      "a hold that is over again",
      409,
      false,
      async h => {
        await placeHold(h);
        await h.db
          .update(core_user_account_holds)
          .set({ releasedAt: new Date() });
      },
    ],
    [
      "ten minutes",
      409,
      false,
      () => {
        vi.setSystemTime(Date.now() + MFA_ROTATION_TTL_MS);
      },
    ],
    [
      "another browser",
      409,
      false,
      async h => {
        h.useCookies(new Map());
        await h.challenge();
      },
    ],
    [
      "a browser without a device",
      409,
      false,
      h => {
        h.useCookies(new Map());
      },
    ],
    [
      "a newer rotation",
      409,
      false,
      async h => {
        nextStep();
        await h.startRotation();
      },
    ],
    [
      "the loss of AdminCP access",
      403,
      true,
      async h => {
        await h.db
          .delete(core_admin_permissions)
          .where(eq(core_admin_permissions.userId, h.userId));
      },
    ],
    ["the deletion of an administrator", 403, true, scheduleDeletion],
    [
      "a staff reset",
      409,
      false,
      async h => {
        expect(await h.staffReset()).toBe(200);
      },
    ],
  ])(
    "by %s answers %i and changes nothing",
    async (_, status, admin, interrupt) => {
      const h = await createMfaSite({ admin });
      const rotation = await h.startRotation();
      await interrupt(h);
      const factor = h.factor();
      const state = await h.state();

      expect((await h.rotate(rotation)).status).toBe(status);

      expect(h.factor()).toEqual(factor);
      expect(await h.state()).toBe(state);
      expect(state).not.toBe("rotated");
      expect(h.rows(core_users_mfa_recovery_codes)).toEqual([]);
      expect(h.sessions()).toEqual(NO_SESSION);
    },
  );

  it("by the end of the account leaves no session", async () => {
    const h = await createMfaSite();
    const rotation = await h.startRotation();
    // The memory database has no cascade, so the challenge outlives it here.
    await h.db.delete(core_users).where(eq(core_users.id, h.userId));

    expect((await h.rotate(rotation)).status).toBe(403);
    expect(h.sessions()).toEqual(NO_SESSION);
  });

  it("keeps each token to its own step", async () => {
    const h = await createMfaSite();
    const other = await h.challenge();
    const rotation = await h.startRotation();

    // Starting a rotation dropped the challenge that was still open.
    expect((await h.prove(other, codeOf(OLD_SEED, 1))).status).toBe(400);
    expect(
      (
        await h.prove(
          { challengeToken: rotation.rotationToken, methods: [] },
          codeOf(OLD_SEED, 1),
        )
      ).status,
    ).toBe(400);
    const { challengeToken } = await h.challenge();
    expect(
      (await h.rotate({ ...rotation, rotationToken: challengeToken })).status,
    ).toBe(409);
  });

  it("goes on after a failed commit, with the old app still in charge", async () => {
    const h = await createMfaSite();
    const rotation = await h.startRotation();
    const before = [h.account(), h.factor()];
    h.publish.mockRejectedValueOnce(new Error("not today"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect((await h.rotate(rotation)).status).toBe(500);

    expect([h.account(), h.factor()]).toEqual(before);
    expect(h.rows(core_users_mfa_recovery_codes)).toEqual([]);
    expect(h.sessions()).toEqual(NO_SESSION);
    expect((await h.rotate(rotation)).status).toBe(201);
  });

  /**
   * The memory database takes no row locks: PostgreSQL answers `409` to the
   * second one, which waits for the account and finds no continuation.
   */
  it("replaces the authenticator once for two answers at the same time", async () => {
    const h = await createMfaSite();
    const rotation = await h.startRotation();
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const answers = await Promise.all([h.rotate(rotation), h.rotate(rotation)]);

    expect(answers.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(h.rows(core_users_mfa_recovery_codes)).toHaveLength(10);
    expect(h.sessions().user).toBe(1);
    expect(
      h.emit.mock.calls.filter(([event]) => event === userMfaAppChangedEvent),
    ).toHaveLength(1);
  });
});

describe("after the new authenticator is stored", () => {
  it("a lost answer costs only the recovery codes", async () => {
    const h = await createMfaSite();
    const rotation = await h.startRotation();
    const before = h.jar();
    await h.rotate(rotation);
    h.useCookies(before);

    expect((await h.rotate(rotation)).status).toBe(409);
    nextStep();
    expect(
      (await h.prove(await h.challenge(), codeOf(rotation.secret))).status,
    ).toBe(201);
  });

  it.each<[string, (h: MfaSite) => unknown]>([
    [
      "the session can't be stored",
      () => {
        vi.spyOn(
          SessionModel.prototype,
          "createSessionByUserId",
        ).mockRejectedValueOnce(new Error("not today"));
      },
    ],
    [
      "a hold gets in between",
      h => {
        h.emit.mockImplementationOnce(async () => {
          await placeHold(h);

          return undefined;
        });
      },
    ],
    [
      "the password changes in between",
      h => {
        const create = SessionModel.prototype.createSessionByUserId;
        vi.spyOn(
          SessionModel.prototype,
          "createSessionByUserId",
        ).mockImplementationOnce(async function (this: SessionModel, ...args) {
          const session = await create.apply(this, args);
          await h.db
            .update(core_users)
            .set({ password: "changed" })
            .where(eq(core_users.id, h.userId));

          return session;
        });
      },
    ],
  ])(
    "hands the codes out and asks to sign in again when %s",
    async (_, fail) => {
      const h = await createMfaSite();
      const rotation = await h.startRotation();
      fail(h);

      const response = await h.rotate(rotation);

      expect(response.status).toBe(201);
      const { recoveryCodes, signIn } = (await response.json()) as Rotated;
      expect(signIn).toEqual({ status: "sign_in_again" });
      expect(recoveryCodes).toHaveLength(10);
      expect(h.sessions()).toEqual(NO_SESSION);
      expect(await h.state()).toBe("rotated");
    },
  );

  it("keeps an account scheduled for deletion on hold until it is cancelled", async () => {
    const h = await createMfaSite();
    await scheduleDeletion(h);

    const response = await h.rotate(await h.startRotation());

    const { recoveryCodes, signIn } = (await response.json()) as Rotated;
    expect(signIn).toMatchObject({
      hold: { error: "account_deletion_pending" },
      status: "deletion_hold",
    });
    expect(recoveryCodes).toHaveLength(10);
    expect(h.sessions()).toEqual(NO_SESSION);

    const cancelled = await h.post("/sign_in/cancel-deletion", {
      token: signIn.hold?.token,
    });
    expect(cancelled.status).toBe(201);
    expect(h.sessions()).toEqual(USER_SESSION);
  });
});

describe("a staff reset", () => {
  it.each([
    ["with its factor", false],
    ["without its factor", true],
  ])(
    "lets the member in again, and is never taken for a rotation, %s",
    async (_, isFactorGone) => {
      const h = await createMfaSite();
      if (isFactorGone) await h.db.delete(core_users_mfa);

      expect(await h.staffReset()).toBe(200);

      expect(h.account()?.mfaRotationState).toBe("reset");
      expect((await h.signIn()).status).toBe(201);
      expect(h.sessions()).toEqual(USER_SESSION);
      expect(await h.staffReset()).toBe(409);
    },
  );
});
