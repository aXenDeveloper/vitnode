import type { Context } from "hono";

import { and, eq, gt } from "drizzle-orm";
import { getCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";

import { core_admin_sessions } from "@/database/admins";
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

  private async findActiveSession(
    hashedToken: string,
    deviceId: number,
  ): Promise<AdminSession | null> {
    const [session] = await this.c
      .get("db")
      .select({
        userId: core_admin_sessions.userId,
        expiresAt: core_admin_sessions.expiresAt,
      })
      .from(core_admin_sessions)
      .where(
        and(
          eq(core_admin_sessions.token, hashedToken),
          eq(core_admin_sessions.deviceId, deviceId),
          gt(core_admin_sessions.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!session) return null;

    const user = await new UserModel().getUserById({
      id: session.userId,
      c: this.c,
    });

    return user ? { expiresAt: session.expiresAt, user } : null;
  }

  /**
   * @param options.identityConfirmed The sign-in used a second factor, so
   * actions behind "confirm it's you" need no new code for a while.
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

    await this.c
      .get("db")
      .insert(core_admin_sessions)
      .values({
        token: hashedToken,
        userId,
        expiresAt: new Date(
          Date.now() + this.c.get("core").authorization.adminCookieExpires,
        ),
        deviceId: device.id,
        identityConfirmedAt: identityConfirmed ? new Date() : null,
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

    // Fast path: skip the session + user lookups for a session resolved on a
    // recent request. Admin status is still re-checked live below so a revoked
    // admin loses access immediately, not when the cache expires.
    const cached = await cache.getSystem<AdminSession>(cacheKey);
    const session = cached
      ? reviveAdminSession(cached)
      : await this.findActiveSession(hashedToken, device.id);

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
