import type { Table } from "drizzle-orm";
import type { Context, Next } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { Secret, TOTP } from "otpauth";
import { vi } from "vitest";

import type {
  EnvVariablesVitNode,
  EnvVitNode,
} from "@/middlewares/global.middleware";

import { buildModule } from "@/builders";
import { core_users_deletions } from "@/database/account-deletions";
import { core_admin_permissions, core_admin_sessions } from "@/database/admins";
import {
  core_mfa_challenges,
  core_users_mfa,
  core_users_mfa_recovery_codes,
} from "@/database/mfa";
import { core_sessions } from "@/database/sessions";
import { core_users } from "@/database/users";
import { loadSecretBoxKey } from "@/lib/crypto/secret-box";
import { TOTP_PERIOD_SECONDS } from "@/lib/mfa/totp";
import { PasswordModel } from "@/models/password";
import { SessionModel } from "@/models/session";
import {
  completeSignIn,
  type SignInMethod,
} from "@/models/user/complete-sign-in";
import {
  insertImportedAccount,
  readImportedTotpStates,
} from "@/models/user/import-account";
import { resetUserMfaAdminRoute } from "@/modules/admin/users/routes/mfa-reset.route";
import { mfaUserModule } from "@/modules/users/mfa/mfa.module";
import { mfaRequiredBody } from "@/modules/users/mfa/mfa.schema";
import { cancelDeletionSignInRoute } from "@/modules/users/routes/cancel-deletion-sign-in.route";
import { changePasswordRoute } from "@/modules/users/routes/change-password.route";
import { signInMfaRotationRoute } from "@/modules/users/routes/sign-in-mfa-rotation.route";
import { signInMfaRoute } from "@/modules/users/routes/sign-in-mfa.route";
import { signInRoute } from "@/modules/users/routes/sign-in.route";

import { createTestCache } from "./cache";
import { createImportMembersWorld, ROLE, USER } from "./import-members";
import { SESSION_AUTHORIZATION } from "./sessions";
import { grantStaffPermissions } from "./staff-permissions";

/** Freeze the clock here before you call {@link createMfaSite}. */
export const MFA_NOW = new Date("2026-12-25T12:00:00.000Z");
export const MFA_STEP = MFA_NOW.getTime() / 1000 / TOTP_PERIOD_SECONDS;
/** Of the imported authenticator. Synthetic, like every secret here. */
export const OLD_SEED = "JBSWY3DPEHPK3PXP";
export const MFA_PASSWORD = "Test123!";
const EMAIL = "jan@example.com";
const PASSWORD_HASH = await new PasswordModel().encryptPassword(MFA_PASSWORD);

export const codeOf = (seed: string, offsetSteps = 0) =>
  new TOTP({ secret: Secret.fromBase32(seed) }).generate({
    timestamp: Date.now() + offsetSteps * TOTP_PERIOD_SECONDS * 1000,
  });
export const nextStep = () => {
  vi.setSystemTime(Date.now() + TOTP_PERIOD_SECONDS * 1000);
};
/** Six digits none of the steps around now has. */
export const wrongCodeOf = (seed: string) => {
  const near = [-1, 0, 1].map(offset => codeOf(seed, offset));

  return (
    ["000000", "111111", "222222"].find(code => !near.includes(code)) ??
    "333333"
  );
};

export interface Challenge {
  challengeToken: string;
  methods: string[];
}
export interface Rotation {
  rotationToken: string;
  secret: string;
  uri: string;
}
export interface Rotated {
  recoveryCodes: string[];
  signIn: { hold?: { token: string }; id?: number; status: string };
}

/**
 * One member, imported with an authenticator or (`imported: false`) without,
 * and the real routes they sign in and manage two-factor sign-in with, over a
 * memory database and real sessions.
 */
export const createMfaSite = async ({
  admin = false,
  imported = true,
  passkeysCount = true,
}: { admin?: boolean; imported?: boolean; passkeysCount?: boolean } = {}) => {
  const seeded: Table[] = [
    core_admin_sessions,
    core_mfa_challenges,
    core_sessions,
    core_users_deletions,
    core_users_mfa,
    core_users_mfa_recovery_codes,
  ];
  const world = createImportMembersWorld({
    seed: seeded.map(table => [table, []]),
  });
  const { memory, site } = world;
  const { db } = memory;
  await loadSecretBoxKey(site);
  const { userId } = await world.transaction(
    async tx =>
      await insertImportedAccount(world.c, tx, {
        createdAt: new Date("2011-03-05T18:20:31.000Z"),
        email: EMAIL,
        emailVerified: true,
        hashedPassword: PASSWORD_HASH,
        name: "Jan",
        roleId: ROLE.READER,
        totp: imported
          ? { lastUsedStep: MFA_STEP - 1, secretBase32: OLD_SEED }
          : undefined,
      }),
  );
  if (admin) {
    await db
      .insert(core_admin_permissions)
      .values({ permissions: [], roleId: null, unrestricted: false, userId });
  }

  const cache = createTestCache();
  await grantStaffPermissions(cache, {
    permissions: [
      { module: "users", permission: "can_reset_mfa", plugin: "@vitnode/core" },
    ],
    userId: USER.ROOT,
  });
  const publish = vi.fn(async (_input: { type: unknown }) => Promise.resolve());
  const emit = vi.fn(async (_event: unknown, _payload: unknown) =>
    Promise.resolve(undefined),
  );
  const staffPath = "/api/@vitnode/core/admin/users";
  const app = new OpenAPIHono<EnvVitNode>();
  app.use("*", async (c: Context<EnvVitNode>, next: Next) => {
    c.set("core", {
      authorization: {
        ...SESSION_AUTHORIZATION,
        twoFactor: { passkeysCount, requireForAdmins: false },
      },
      metadata: { shortTitle: "Site", title: "Test site" },
    } as unknown as EnvVariablesVitNode["core"]);
    c.set("cache", cache);
    c.set("db", db as unknown as EnvVariablesVitNode["db"]);
    c.set("events", { emit } as unknown as EnvVariablesVitNode["events"]);
    c.set("i18n", {
      defaultLocale: "en",
    } as unknown as EnvVariablesVitNode["i18n"]);
    c.set("ipAddress", "203.0.113.7");
    c.set("notifications", {
      publish,
    } as unknown as EnvVariablesVitNode["notifications"]);
    if (c.req.path.startsWith(staffPath)) {
      c.set("admin", {
        user: { id: USER.ROOT },
      } as unknown as EnvVariablesVitNode["admin"]);
    }
    c.set("user", await new SessionModel(c).getUser());
    await next();
  });
  for (const built of [
    signInRoute,
    signInMfaRoute,
    signInMfaRotationRoute,
    cancelDeletionSignInRoute,
    changePasswordRoute,
  ]) {
    app.openapi(built.route, built.handler);
  }
  app.route("/mfa", mfaUserModule.hono);
  app.route(
    staffPath,
    buildModule({ name: "users", routes: [resetUserMfaAdminRoute] }).hono,
  );
  // What SSO and passkey routes do once their provider or key is checked.
  app.post("/primary", async c => {
    const result = await completeSignIn(
      c,
      await c.req.json<{
        admin: boolean;
        method: SignInMethod;
        userId: number;
      }>(),
    );

    return result.kind === "mfa_required"
      ? c.json(mfaRequiredBody(result), 401)
      : c.json({ kind: result.kind }, 201);
  });
  let task: ((c: Context) => Promise<unknown>) | undefined;
  app.post("/run", async c => {
    const value = await task?.(c);

    return c.json({ value: value ?? null });
  });

  let jar = new Map<string, string>();
  const post = async (path: string, body: unknown = {}, method = "POST") => {
    const response = await app.request(path, {
      body: method === "POST" ? JSON.stringify(body) : undefined,
      headers: {
        "content-type": "application/json",
        cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
      },
      method,
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair = ""] = line.split(";");
      const [name = "", value = ""] = pair.split("=");
      if (value === "" || /max-age=0/i.test(line)) jar.delete(name);
      else jar.set(name, value);
    }

    return response;
  };

  const signIn = async () =>
    await post("/sign_in", {
      email: EMAIL,
      isAdmin: admin,
      password: MFA_PASSWORD,
    });
  const jsonOf = async <T>(status: number, response: Response): Promise<T> => {
    if (response.status !== status) {
      throw new Error(`Got ${response.status} instead of ${status}.`);
    }

    return (await response.json()) as T;
  };
  const challenge = async () => await jsonOf<Challenge>(401, await signIn());
  const prove = async ({ challengeToken }: Challenge, code: string) =>
    await post("/sign_in/mfa", { challengeToken, code });

  return {
    ...world,
    challenge,
    db,
    emit,
    jar: () => new Map(jar),
    jsonOf,
    post,
    prove,
    publish,
    signIn,
    userId,
    /** The account's row. */
    account: () => memory.rows(core_users).find(({ id }) => id === userId),
    factor: () => memory.rows(core_users_mfa)[0],
    inRequest: async (work: (c: Context) => Promise<unknown>) => {
      task = work;

      return await post("/run");
    },
    rotate: async ({ rotationToken, secret }: Rotation, code?: string) =>
      await post("/sign_in/mfa/rotation", {
        code: code ?? codeOf(secret),
        rotationToken,
      }),
    /** Session rows and session cookies, of both kinds. */
    sessions: () => ({
      admin: memory.rows(core_admin_sessions).length,
      cookies: [...jar.keys()].filter(
        name => name !== SESSION_AUTHORIZATION.deviceCookieName,
      ),
      user: memory.rows(core_sessions).length,
    }),
    staffReset: async () =>
      (await post(`${staffPath}/${userId}/mfa`, undefined, "DELETE")).status,
    /** Up to the new secret: password, then a code of the old app. */
    startRotation: async () =>
      await jsonOf<Rotation>(
        401,
        await prove(await challenge(), codeOf(OLD_SEED)),
      ),
    state: async () =>
      (
        await world.transaction(
          async tx => await readImportedTotpStates(world.c, tx, [userId]),
        )
      ).get(userId),
    useCookies: (cookies: Map<string, string>) => {
      jar = new Map(cookies);
    },
  };
};

export type MfaSite = Awaited<ReturnType<typeof createMfaSite>>;
