import type { Context } from "hono";

import { and, eq, gt } from "drizzle-orm";
import { getCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";

import { core_user_account_holds } from "@/database/account-holds";
import { core_admin_sessions } from "@/database/admins";
import { core_users } from "@/database/users";
import {
  bindAuthProof,
  holdInForceSince,
  lockEligibleAccount,
} from "@/lib/account-holds/auth-state";
import { deleteAuthCookie, setAuthCookie } from "@/lib/auth-cookie";
import { cacheStore } from "@/lib/cache";
import { isStaff } from "@/lib/check-staff-permission";
import { hashSessionToken } from "@/lib/session-token";

import { DeviceModel } from "./device";
import {
  type AdminSession,
  adminSessionCacheKey,
  isAdminSessionExtensionDue,
  reviveAdminSession,
  sessionCacheTtl,
  type SessionUser,
} from "./session-cache";
import { UserModel } from "./user";

export class SessionAdminModel {
  constructor(c: Context) {
    this.c = c;
  }
  protected readonly c: Context;

  private async extendSession({
    deviceId,
    hashedToken,
    user,
  }: {
    deviceId: number;
    hashedToken: string;
    user: SessionUser;
  }): Promise<AdminSession> {
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + this.c.get("core").authorization.adminCookieExpires,
    );

    await this.c
      .get("db")
      .update(core_admin_sessions)
      .set({ expiresAt, lastSeen: now })
      .where(
        and(
          eq(core_admin_sessions.token, hashedToken),
          eq(core_admin_sessions.deviceId, deviceId),
        ),
      );

    return { expiresAt, user };
  }

  /**
   * The session as the database has it now, or `null` once it expired, was
   * revoked or its account is on hold. Read on every AdminCP request, so a
   * cached admin can never outlive the session.
   */
  private async findLiveSession(hashedToken: string, deviceId: number) {
    const now = new Date();
    const [session] = await this.c
      .get("db")
      .select({
        expiresAt: core_admin_sessions.expiresAt,
        holdId: core_user_account_holds.id,
        revision: core_users.authRevision,
        userId: core_admin_sessions.userId,
      })
      .from(core_admin_sessions)
      .innerJoin(core_users, eq(core_users.id, core_admin_sessions.userId))
      .leftJoin(
        core_user_account_holds,
        and(
          eq(core_user_account_holds.userId, core_admin_sessions.userId),
          holdInForceSince(now),
        ),
      )
      .where(
        and(
          eq(core_admin_sessions.token, hashedToken),
          eq(core_admin_sessions.deviceId, deviceId),
          gt(core_admin_sessions.expiresAt, now),
        ),
      )
      .limit(1);

    return session && !session.holdId ? session : null;
  }

  /**
   * @param options.identityConfirmed The sign-in used a second factor, so
   * actions behind "confirm it's you" need no new code for a while.
   *
   * @throws {HTTPException} 403 without admin access, while the account is on
   * hold, or when the sign-in began before a hold. No cookie is set.
   */
  async createSessionByUserId(
    userId: number,
    { identityConfirmed = false }: { identityConfirmed?: boolean } = {},
  ) {
    if (!(await isStaff(this.c, { live: true, type: "admin", userId }))) {
      throw new HTTPException(403);
    }

    const randomBytes = new Uint8Array(64);
    crypto.getRandomValues(randomBytes);

    let token = "";
    for (const byte of randomBytes) {
      token += byte.toString(16).padStart(2, "0");
    }

    const hashedToken = await hashSessionToken(token);
    const device = await new DeviceModel(this.c).getOrCreateDeviceId();

    await this.c.get("db").transaction(async tx => {
      await lockEligibleAccount(this.c, tx, userId);
      await tx.insert(core_admin_sessions).values({
        token: hashedToken,
        userId,
        expiresAt: new Date(
          Date.now() + this.c.get("core").authorization.adminCookieExpires,
        ),
        deviceId: device.id,
        identityConfirmedAt: identityConfirmed ? new Date() : null,
      });
    });

    setAuthCookie(
      this.c,
      this.c.get("core").authorization.adminCookieName,
      token,
    );

    return { token };
  }

  async deleteSession() {
    const token = getCookie(
      this.c,
      this.c.get("core").authorization.adminCookieName,
    );
    if (!token) return;

    const hashedToken = await hashSessionToken(token);
    const device = await new DeviceModel(this.c).getExistingDeviceId();

    await this.c
      .get("db")
      .delete(core_admin_sessions)
      .where(eq(core_admin_sessions.token, hashedToken));

    // Drop the cached resolution so getUser stops returning this admin before
    // the TTL would naturally expire it. Nothing to drop when the device is
    // unknown - the key is built from its id, so no entry was ever written.
    if (device) {
      await cacheStore(this.c).deleteSystem(
        adminSessionCacheKey(hashedToken, device.id),
      );
    }

    deleteAuthCookie(this.c, this.c.get("core").authorization.adminCookieName);
  }

  /**
   * When the admin last proved who they are in this AdminCP session: signing
   * in, or confirming with a second factor since. `null` without a session.
   */
  async getLastAuthenticatedAt(): Promise<Date | null> {
    const token = getCookie(
      this.c,
      this.c.get("core").authorization.adminCookieName,
    );
    if (!token) return null;

    const [row] = await this.c
      .get("db")
      .select({
        createdAt: core_admin_sessions.createdAt,
        identityConfirmedAt: core_admin_sessions.identityConfirmedAt,
      })
      .from(core_admin_sessions)
      .where(eq(core_admin_sessions.token, await hashSessionToken(token)))
      .limit(1);
    if (!row) return null;

    return row.identityConfirmedAt && row.identityConfirmedAt > row.createdAt
      ? row.identityConfirmedAt
      : row.createdAt;
  }

  async getSession({
    extend,
  }: {
    extend: boolean;
  }): Promise<AdminSession | null> {
    const { authorization } = this.c.get("core");
    const token = getCookie(this.c, authorization.adminCookieName);
    if (!token) return null;

    const [device, hashedToken] = await Promise.all([
      new DeviceModel(this.c).getExistingDeviceId(),
      hashSessionToken(token),
    ]);
    if (!device) return null;

    const cache = cacheStore(this.c);
    const cacheKey = adminSessionCacheKey(hashedToken, device.id);

    // The session itself is read live, and so is admin status below: a revoked
    // session or admin loses access at once, not when the cache expires. Only
    // the user's own record comes from the cache.
    const live = await this.findLiveSession(hashedToken, device.id);
    const stored = live && (await cache.getSystem<AdminSession>(cacheKey));
    const cached = stored?.user.id === live?.userId ? stored : null;
    const user =
      live && !cached
        ? await new UserModel().getUserById({ id: live.userId, c: this.c })
        : null;
    const session = cached
      ? reviveAdminSession(cached)
      : live && user
        ? { expiresAt: live.expiresAt, user }
        : null;
    if (live) {
      bindAuthProof(this.c, live.userId, { revision: live.revision });
    }

    if (!session) {
      deleteAuthCookie(this.c, authorization.adminCookieName);

      return null;
    }

    if (
      !(await isStaff(this.c, {
        live: true,
        type: "admin",
        userId: session.user.id,
      }))
    ) {
      await this.deleteSession();

      return null;
    }

    const current =
      extend &&
      isAdminSessionExtensionDue({
        expiresAt: session.expiresAt,
        idleTimeoutMs: authorization.adminCookieExpires,
      })
        ? await this.extendSession({
            deviceId: device.id,
            hashedToken,
            user: session.user,
          })
        : session;

    if (cached && current === session) return current;

    // Cap the TTL to the session's remaining lifetime so an expired session is
    // never served from cache.
    const ttl = sessionCacheTtl(current.expiresAt);
    if (ttl > 0) await cache.setSystem(cacheKey, current, ttl);

    return current;
  }
}
