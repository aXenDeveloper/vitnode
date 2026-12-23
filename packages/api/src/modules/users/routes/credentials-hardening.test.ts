import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { scryptSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { EnvVariablesVitNode } from "@/middlewares/global.middleware";

import { core_user_account_holds } from "@/database/account-holds";
import { core_mfa_challenges, core_users_mfa } from "@/database/mfa";
import { core_roles } from "@/database/roles";
import { core_sessions } from "@/database/sessions";
import { core_users, core_users_forgot_password } from "@/database/users";
import { insertAccountHold } from "@/lib/account-holds/holds";
import { hashSessionToken } from "@/lib/session-token";
import { DeviceModel } from "@/models/device";
import { ForgotPasswordTokenModel, PasswordModel } from "@/models/password";
import { SessionModel } from "@/models/session";
import { SessionAdminModel } from "@/models/session-admin";
import { SSOModel } from "@/models/sso";
import { createMemoryDb } from "@/tests/memory-db";
import { SESSION_AUTHORIZATION } from "@/tests/sessions";

import {
  USER_EMAIL_MAX_LENGTH,
  USER_NAME_MAX_LENGTH,
  USER_PASSWORD_MAX_LENGTH,
} from "../lib/credential-limits";
import { linkRoute } from "../sso/routes/link.route";
import { changePasswordRoute } from "./change-password.route";
import { resetPasswordRoute } from "./reset-password.route";
import { signInRoute } from "./sign-in.route";
import { signUpRoute } from "./sign-up.route";

const PASSWORD = "Test123!";
const STORED_PASSWORD = await new PasswordModel().encryptPassword(PASSWORD);
const LEGACY_SALT = "ab".repeat(16);
const LEGACY_HASH = `${LEGACY_SALT}:${scryptSync(PASSWORD, LEGACY_SALT, 64).toString("hex")}`;
/** `PASSWORD` from PHP 8.4 `password_hash()`. */
const BCRYPT_HASH =
  "$2y$10$8.7aB1IuHDormKoqI7HDAeIFne06UKEt.GqhpHkvYgQcVIyNBStU6";
const MEMBER = {
  avatarColor: "aaaaaa",
  email: "test@test.com",
  authRevision: 0,
  emailVerified: true,
  id: 1,
  ipAddress: "203.0.113.7",
  language: "en",
  name: "tester",
  nameCode: "tester",
  password: STORED_PASSWORD,
  roleId: 2,
};

const harness = ({
  withEmail = true,
  hash = STORED_PASSWORD,
  withTotp = false,
}: { hash?: string; withEmail?: boolean; withTotp?: boolean } = {}) => {
  const memory = createMemoryDb([
    [
      core_roles,
      [
        { default: false, id: 1, root: true },
        { default: true, id: 2, root: false },
      ],
    ],
    [core_users, [{ ...MEMBER, password: hash }]],
    [core_users_forgot_password, []],
    [
      core_users_mfa,
      withTotp
        ? [{ enabledAt: new Date(), totpSecret: "sealed", userId: MEMBER.id }]
        : [],
    ],
  ]);
  const background: Promise<unknown>[] = [];
  const send = vi.fn(async () => Promise.resolve());
  vi.spyOn(SessionModel.prototype, "createSessionByUserId").mockResolvedValue({
    token: "session-token",
  });
  vi.spyOn(
    SessionAdminModel.prototype,
    "createSessionByUserId",
  ).mockResolvedValue({ token: "admin-token" });

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("core", {
      authorization: SESSION_AUTHORIZATION,
      email: withEmail ? { adapter: { sendEmail: vi.fn() } } : undefined,
    } as unknown as EnvVariablesVitNode["core"]);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("email", {
      send,
      flushAfterResponse: vi.fn(),
    } as unknown as Context["var"]["email"]);
    c.set("events", {
      emit: vi.fn(async () => Promise.resolve(undefined)),
    } as unknown as Context["var"]["events"]);
    c.set("ipAddress", "203.0.113.7");
    c.set("user", null as Context["var"]["user"]);
    await next();
  });
  for (const built of [
    changePasswordRoute,
    resetPasswordRoute,
    signInRoute,
    signUpRoute,
  ]) {
    app.openapi(built.route, built.handler);
  }
  const sso = new OpenAPIHono();
  sso.openapi(linkRoute.route, linkRoute.handler);
  app.route("/sso", sso);

  const post = async (path: string, body: unknown) =>
    await app.request(
      path,
      {
        body: JSON.stringify(body),
        headers: { "content-type": "application/json" },
        method: "POST",
      },
      undefined,
      {
        waitUntil: task => {
          background.push(task);
        },
        passThroughOnException: () => undefined,
        props: {},
      },
    );
  return { post, send, background, memory };
};

afterEach(() => {
  vi.restoreAllMocks();
});

it.each([
  ["legacy scrypt", LEGACY_HASH],
  ["imported bcrypt", BCRYPT_HASH],
])(
  "upgrades a hash in %s only after correct proof and retains the old password",
  async (_, hash) => {
    const h = harness({ hash });
    const signIn = async (password: string) =>
      await h.post("/sign_in", { email: MEMBER.email, password });
    expect((await signIn("wrong")).status).toBe(403);
    expect(h.memory.rows(core_users)[0].password).toBe(hash);
    expect((await signIn(PASSWORD)).status).toBe(201);
    const updated = String(h.memory.rows(core_users)[0].password);
    expect(new PasswordModel().needsUpgrade(updated)).toBe(false);
    expect((await signIn(PASSWORD)).status).toBe(201);
    expect(h.memory.rows(core_users)[0].password).toBe(updated);
  },
);

describe("a password reset that commits during a sign-in with an imported hash", () => {
  const RESET_HASH = "the hash the reset stored";
  const signInDuringReset = async (
    race: (h: ReturnType<typeof harness>, reset: () => Promise<void>) => void,
    withTotp = false,
  ) => {
    const h = harness({ hash: BCRYPT_HASH, withTotp });
    race(h, async () => {
      await h.memory.db.update(core_users).set({ password: RESET_HASH });
    });
    const response = await h.post("/sign_in", {
      email: MEMBER.email,
      password: PASSWORD,
    });
    expect(response.status).toBe(403);
    expect(h.memory.rows(core_users)[0].password).toBe(RESET_HASH);

    return h;
  };

  it("is not overwritten by the upgrade, and no session starts", async () => {
    await signInDuringReset((_, reset) => {
      vi.spyOn(PasswordModel.prototype, "encryptPassword").mockImplementation(
        async () => {
          await reset();

          return STORED_PASSWORD;
        },
      );
    });

    expect(SessionModel.prototype.createSessionByUserId).not.toHaveBeenCalled();
  });

  it("ends the session that sign-in had just created", async () => {
    const h = await signInDuringReset((harnessed, reset) => {
      vi.spyOn(
        SessionModel.prototype,
        "createSessionByUserId",
      ).mockImplementation(async userId => {
        await harnessed.memory.db.insert(core_sessions).values({
          deviceId: 1,
          expiresAt: new Date(Date.now() + 60_000),
          token: await hashSessionToken("raced-token"),
          userId,
        });
        await reset();

        return { token: "raced-token" };
      });
    });

    expect(h.memory.rows(core_sessions)).toEqual([]);
  });

  it("removes the two-factor challenge", async () => {
    const h = await signInDuringReset((_, reset) => {
      vi.spyOn(DeviceModel.prototype, "getOrCreateDeviceId").mockImplementation(
        async () => {
          await reset();

          return { id: 1, publicId: "device" };
        },
      );
    }, true);

    expect(DeviceModel.prototype.getOrCreateDeviceId).toHaveBeenCalledOnce();
    expect(h.memory.rows(core_mfa_challenges)).toEqual([]);
  });
});

/**
 * In PostgreSQL the hold locks the account row before it raises `authRevision`,
 * and the upgrade updates that same row on the condition of the old revision:
 * whichever commits second sees the other. The memory database shows both ends,
 * not the lock.
 */
describe("a hold placed while an imported hash is upgraded", () => {
  const signInDuringHold = async ({ release }: { release: boolean }) => {
    const h = harness({ hash: BCRYPT_HASH });
    const { encryptPassword } = PasswordModel.prototype;
    vi.spyOn(PasswordModel.prototype, "encryptPassword").mockImplementationOnce(
      async function (this: PasswordModel, password) {
        await h.memory.db.transaction(async tx =>
          insertAccountHold(tx as Context["var"]["db"], {
            actor: { type: "system" },
            reason: "security",
            userId: MEMBER.id,
          }),
        );
        if (release) await releaseAll();

        return await encryptPassword.call(this, password);
      },
    );
    const releaseAll = async () => {
      await h.memory.db
        .update(core_user_account_holds)
        .set({ releasedAt: new Date() });
    };
    const signIn = async () =>
      await h.post("/sign_in", { email: MEMBER.email, password: PASSWORD });

    return { ...h, raced: await signIn(), releaseAll, signIn };
  };

  it.each([
    ["is still active", false],
    ["was released at once", true],
  ])(
    "keeps the old hash and starts no session when it %s",
    async (_, release) => {
      const h = await signInDuringHold({ release });

      expect(h.raced.status).toBe(403);
      expect(h.memory.rows(core_users)[0].password).toBe(BCRYPT_HASH);
      expect(
        SessionModel.prototype.createSessionByUserId,
      ).not.toHaveBeenCalled();

      await h.releaseAll();
      expect((await h.signIn()).status).toBe(201);
      expect(
        new PasswordModel().needsUpgrade(
          String(h.memory.rows(core_users)[0].password),
        ),
      ).toBe(false);
    },
  );
});

describe("an account on hold", () => {
  const RESET_TOKEN = "r".repeat(43);
  const placeHold = async (h: ReturnType<typeof harness>) => {
    await h.memory.db.transaction(async tx =>
      insertAccountHold(tx as Context["var"]["db"], {
        actor: { type: "system" },
        reason: "security",
        userId: MEMBER.id,
      }),
    );
  };
  const sendLink = async (h: ReturnType<typeof harness>) => {
    await h.memory.db.insert(core_users_forgot_password).values({
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
      ipAddress: MEMBER.ipAddress,
      token: new ForgotPasswordTokenModel().hashResetToken(RESET_TOKEN),
      userId: MEMBER.id,
    });
  };

  it.each([
    ["with", true],
    ["without", false],
  ])(
    "is only named after the right password on the public form, %s two-factor sign-in",
    async (_, withTotp) => {
      const h = harness({ withTotp });
      await placeHold(h);
      const signIn = async (password: string, isAdmin = false) => {
        const response = await h.post("/sign_in", {
          email: MEMBER.email,
          isAdmin,
          password,
        });

        return [response.status, await response.text()];
      };

      expect(await signIn(PASSWORD)).toEqual([
        403,
        JSON.stringify({ error: "account_on_hold" }),
      ]);
      const wrong = await signIn("wrong");
      expect(wrong[0]).toBe(403);
      expect(wrong[1]).not.toContain("hold");
      expect(await signIn(PASSWORD, true)).toEqual(wrong);
      expect(h.memory.rows(core_mfa_challenges)).toEqual([]);
      expect(
        SessionModel.prototype.createSessionByUserId,
      ).not.toHaveBeenCalled();
    },
  );

  it("gets the usual answer to a reset request, and no link", async () => {
    const h = harness();
    await placeHold(h);

    const response = await h.post("/reset-password", { email: MEMBER.email });
    await Promise.all(h.background);

    expect(response.status).toBe(201);
    expect(h.send).not.toHaveBeenCalled();
    expect(h.memory.rows(core_users_forgot_password)).toEqual([]);
  });

  it.each([
    ["sent before the hold", [sendLink, placeHold]],
    ["that got through anyway", [placeHold, sendLink]],
  ])("keeps its password against a reset link %s", async (_, steps) => {
    const h = harness();
    for (const step of steps) await step(h);

    const response = await h.post("/change-password", {
      password: "Another123!",
      token: RESET_TOKEN,
      userId: MEMBER.id,
    });

    expect(response.status).toBe(400);
    expect(h.memory.rows(core_users)[0].password).toBe(STORED_PASSWORD);
  });
});

describe("the session token stays in its HttpOnly cookie", () => {
  it("is not in a member's sign-in answer", async () => {
    const h = harness();

    const response = await h.post("/sign_in", {
      email: MEMBER.email,
      password: PASSWORD,
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: MEMBER.id });
  });

  it("is not in an AdminCP sign-in answer", async () => {
    const h = harness();

    const response = await h.post("/sign_in", {
      email: MEMBER.email,
      isAdmin: true,
      password: PASSWORD,
    });

    expect(await response.json()).toEqual({ id: MEMBER.id });
  });

  it("is not in the answer to linking an SSO identity", async () => {
    const h = harness();
    vi.spyOn(SSOModel.prototype, "link").mockResolvedValue({
      userId: MEMBER.id,
    });

    const response = await h.post("/sso/google/link", {
      password: PASSWORD,
      token: "t".repeat(32),
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: MEMBER.id });
  });
});

describe("a password reset request says nothing about the address", () => {
  it("answers a registered and an unknown address the same way without email", async () => {
    const h = harness({ withEmail: false });

    const known = await h.post("/reset-password", { email: MEMBER.email });
    const unknown = await h.post("/reset-password", {
      email: "nobody@example.com",
    });

    expect([known.status, unknown.status]).toEqual([404, 404]);
    expect(await known.text()).toBe(await unknown.text());
  });

  it("answers a registered and an unknown address the same way with email", async () => {
    const h = harness();

    const known = await h.post("/reset-password", { email: MEMBER.email });
    const unknown = await h.post("/reset-password", {
      email: "nobody@example.com",
    });

    expect([known.status, unknown.status]).toEqual([201, 201]);
    expect(await known.text()).toBe(await unknown.text());
    await Promise.all(h.background);
    expect(h.send).toHaveBeenCalledOnce();
  });
});

describe("credential length limits", () => {
  const tooLongPassword = "A1!".padEnd(USER_PASSWORD_MAX_LENGTH + 1, "a");
  const tooLongEmail = `${"a".repeat(USER_EMAIL_MAX_LENGTH)}@example.com`;

  it("refuses an oversized sign-in password before hashing anything", async () => {
    const h = harness();
    const verify = vi.spyOn(PasswordModel.prototype, "verifyPassword");

    const response = await h.post("/sign_in", {
      email: MEMBER.email,
      password: tooLongPassword,
    });

    expect(response.status).toBe(400);
    expect(verify).not.toHaveBeenCalled();
  });

  it("still checks a password right at the limit", async () => {
    const h = harness();

    const response = await h.post("/sign_in", {
      email: MEMBER.email,
      password: "a".repeat(USER_PASSWORD_MAX_LENGTH),
    });

    expect(response.status).toBe(403);
  });

  it("refuses an oversized sign-in email", async () => {
    const h = harness();

    const response = await h.post("/sign_in", {
      email: tooLongEmail,
      password: PASSWORD,
    });

    expect(response.status).toBe(400);
  });

  it.each([
    ["name", { name: "n".repeat(USER_NAME_MAX_LENGTH + 1) }],
    ["email", { email: tooLongEmail }],
    ["password", { password: tooLongPassword }],
  ])("refuses a sign-up with an oversized %s", async (_field, override) => {
    const h = harness();
    const encrypt = vi.spyOn(PasswordModel.prototype, "encryptPassword");

    const response = await h.post("/sign_up", {
      email: "fresh@example.com",
      name: "fresh",
      password: PASSWORD,
      ...override,
    });

    expect(response.status).toBe(400);
    expect(encrypt).not.toHaveBeenCalled();
  });

  it("refuses an oversized new password from a reset link", async () => {
    const h = harness();

    const response = await h.post("/change-password", {
      password: tooLongPassword,
      token: "a".repeat(32),
      userId: MEMBER.id,
    });

    expect(response.status).toBe(400);
  });

  it("refuses an oversized address in a reset request", async () => {
    const h = harness();

    const response = await h.post("/reset-password", { email: tooLongEmail });

    expect(response.status).toBe(400);
  });
});
