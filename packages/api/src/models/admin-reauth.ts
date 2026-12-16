import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { core_users } from "@/database/users";
import {
  ADMIN_REAUTH_FAILED,
  adminReauthMethods,
  jsonForbidden,
} from "@/lib/admin-recent-auth";
import { adminFreshUntil } from "@/lib/admin-session-policy";
import { writeAuditLogBestEffort } from "@/lib/audit/write";
import { cacheStore } from "@/lib/cache";
import { isStaff } from "@/lib/check-staff-permission";
import { findActiveSuspension } from "@/lib/moderation/warnings/suspension";

import { PasskeyError, PasskeyModel } from "./passkey";
import { PasswordModel } from "./password";
import { SessionAdminModel } from "./session-admin";

/** Failed confirmations an administrator gets before a cooldown. */
export const ADMIN_REAUTH_MAX_FAILURES = 5;
/** How long the failure count lasts, and the cooldown once it is spent. */
export const ADMIN_REAUTH_WINDOW_MS = 15 * 60_000;

interface FailureBudget {
  count: number;
  /** Epoch milliseconds of the first failure in this window. */
  since: number;
}

const budgetKey = (userId: number) => `admin-reauth:failures:${userId}`;
const auditKey = (userId: number, outcome: string) =>
  `admin-reauth:audit:${outcome}:${userId}`;

/** A `429` with `Retry-After`, while an administrator's budget is spent. */
export class AdminReauthThrottledError extends Error {
  constructor(retryAfterSeconds: number) {
    super("admin_reauth_throttled");
    this.name = "AdminReauthThrottledError";
    this.retryAfterSeconds = retryAfterSeconds;
  }

  readonly retryAfterSeconds: number;
}

const failed = () => jsonForbidden({ code: ADMIN_REAUTH_FAILED });

/**
 * Confirms the identity of the administrator on the current AdminCP session,
 * with their password or a user-verified passkey, and records it on that
 * session only. Never creates a session, never extends one, never restarts
 * its lifetime and never touches the public session.
 *
 * Everything is resolved from the server-side session: no email or user id
 * is ever read from the request.
 */
export class AdminReauthModel {
  constructor(c: Context) {
    this.c = c;
  }

  protected readonly c: Context;

  private async assertBudget(userId: number, now: number): Promise<void> {
    const budget = await cacheStore(this.c).getSystem<FailureBudget>(
      budgetKey(userId),
    );
    if (!budget || budget.count < ADMIN_REAUTH_MAX_FAILURES) return;

    const retryAt = budget.since + ADMIN_REAUTH_WINDOW_MS;
    if (retryAt > now) {
      throw new AdminReauthThrottledError(Math.ceil((retryAt - now) / 1000));
    }
  }

  /** One audit entry per outcome per administrator per minute, at most. */
  private async auditOnce(
    user: { id: number; name: string },
    outcome: string,
    input: { action: string; metadata: Record<string, unknown> },
  ): Promise<void> {
    const cache = cacheStore(this.c);
    const key = auditKey(user.id, outcome);
    if (await cache.getSystem<boolean>(key)) return;
    await cache.setSystem(key, true, 60);
    await writeAuditLogBestEffort(this.c, {
      ...input,
      target: { id: user.id, label: user.name, type: "user" },
    });
  }

  /**
   * After a credential checked out: the administrator must still hold admin
   * access and not be suspended (the check itself can take a while), and the
   * session must still be live. Then the confirmation is written.
   */
  private async complete(
    user: { id: number; name: string },
    state: { deviceId: number; id: number },
    method: "passkey" | "password",
  ): Promise<{ freshUntil: Date }> {
    if (
      !(await isStaff(this.c, {
        live: true,
        type: "admin",
        userId: user.id,
      })) ||
      (await findActiveSuspension(this.c, user.id))
    ) {
      throw new HTTPException(403);
    }

    const now = new Date();
    const row = await new SessionAdminModel(this.c).markAuthenticated({
      deviceId: state.deviceId,
      id: state.id,
      now,
      userId: user.id,
    });
    const freshUntil = row
      ? adminFreshUntil(row, this.c.get("core").authorization.adminSession)
      : null;
    if (!freshUntil) throw new HTTPException(403);

    await cacheStore(this.c).deleteSystem(budgetKey(user.id));
    await writeAuditLogBestEffort(this.c, {
      action: "admin_session.reauthenticated",
      metadata: { method },
      target: { id: user.id, label: user.name, type: "user" },
    });

    return { freshUntil };
  }

  private async recordFailure(
    user: { id: number; name: string },
    method: "passkey" | "password",
    now: number,
  ): Promise<void> {
    const cache = cacheStore(this.c);
    const key = budgetKey(user.id);
    const current = await cache.getSystem<FailureBudget>(key);
    const fresh = !current || current.since + ADMIN_REAUTH_WINDOW_MS <= now;
    const next: FailureBudget = fresh
      ? { count: 1, since: now }
      : { count: current.count + 1, since: current.since };
    await cache.setSystem(
      key,
      next,
      Math.ceil((next.since + ADMIN_REAUTH_WINDOW_MS - now) / 1000),
    );

    await this.auditOnce(user, "failed", {
      action: "admin_session.reauth_failed",
      metadata: { method },
    });
  }

  /**
   * Confirms with a user-verified passkey of this administrator, answering a
   * challenge issued to this same session.
   *
   * @throws `403 { code: "ADMIN_REAUTH_FAILED" }` for any failed ceremony.
   */
  async confirmPasskey(
    response: AuthenticationResponseJSON,
  ): Promise<{ freshUntil: Date }> {
    const { state, user } = this.session;
    const now = Date.now();
    await this.assertBudget(user.id, now);

    try {
      await new PasskeyModel(this.c).verifyReauthentication(response, {
        adminSessionId: state.id,
        userId: user.id,
      });
    } catch (error) {
      if (!(error instanceof PasskeyError)) throw error;
      if (error.code === "passkeys_disabled") throw new HTTPException(404);
      await this.recordFailure(user, "passkey", now);
      throw failed();
    }

    return await this.complete(user, state, "passkey");
  }

  /**
   * Confirms with the current password. The stored hash is read again after
   * the comparison, so a password changed meanwhile does not count.
   *
   * @throws `403 { code: "ADMIN_REAUTH_FAILED" }` for a wrong password or an
   * account that cannot use one; {@link AdminReauthThrottledError} while the
   * failure budget is spent.
   */
  async confirmPassword(password: string): Promise<{ freshUntil: Date }> {
    const { state, user } = this.session;
    const now = Date.now();
    await this.assertBudget(user.id, now);

    const methods = await adminReauthMethods(this.c, user.id);
    const readHash = async () =>
      (
        await this.c
          .get("db")
          .select({ password: core_users.password })
          .from(core_users)
          .where(eq(core_users.id, user.id))
          .limit(1)
      )[0]?.password ?? null;

    const hash = methods.includes("password") ? await readHash() : null;
    const passwords = new PasswordModel();
    const matches = hash
      ? await passwords.verifyPassword(password, hash)
      : await passwords.verifyDummyPassword(password).then(() => false);

    if (!matches || (await readHash()) !== hash) {
      await this.recordFailure(user, "password", now);
      throw failed();
    }

    return await this.complete(user, state, "password");
  }

  /** WebAuthn request options for the administrator's own passkeys. */
  async passkeyOptions() {
    const { state, user } = this.session;
    await this.assertBudget(user.id, Date.now());

    return await new PasskeyModel(this.c).reauthenticationOptions({
      adminSessionId: state.id,
      userId: user.id,
    });
  }

  private get session() {
    const user = this.c.get("admin")?.user;
    const state = this.c.get("adminSession");
    if (!(user && state)) throw new HTTPException(403);

    return { state, user };
  }
}
