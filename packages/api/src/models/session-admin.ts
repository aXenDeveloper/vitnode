import type { Context } from "hono";

import { and, eq, gt, isNull, lt, or } from "drizzle-orm";
import { getCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";

import { core_admin_sessions } from "@/database/admins";
import {
  adminSessionEnd,
  extendedAdminSessionExpiry,
  initialAdminSessionExpiry,
  isAdminSessionLive,
} from "@/lib/admin-session-policy";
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
} from "./session-cache";
import { UserModel } from "./user";

const SESSION_COLUMNS = {
  createdAt: core_admin_sessions.createdAt,
  deviceId: core_admin_sessions.deviceId,
  expiresAt: core_admin_sessions.expiresAt,
  id: core_admin_sessions.id,
  lastAuthenticatedAt: core_admin_sessions.lastAuthenticatedAt,
  lastSeen: core_admin_sessions.lastSeen,
  userId: core_admin_sessions.userId,
};

type SessionRow = Omit<AdminSession, "user"> & { userId: number };

export class SessionAdminModel {
  constructor(c: Context) {
    this.c = c;
  }
  protected readonly c: Context;

  /**
   * Pushes the expiry one idle window on, never past the absolute cap. The
   * write applies only to the same live row and only forwards in time (on
   * `lastSeen`): a request that started earlier and finishes later cannot pull
   * the expiry back, and a session revoked meanwhile matches nothing. Returns
   * the row as written, or `null` when nothing matched.
   */
  private async extendSession(
    session: AdminSession,
    hashedToken: string,
    now: Date,
  ): Promise<AdminSession | null> {
    const expiresAt = extendedAdminSessionExpiry(
      session,
      this.policy,
      now.getTime(),
    );
    // Already capped, or nothing to gain: no write.
    if (
      expiresAt.getTime() <= adminSessionEnd(session, this.policy).getTime()
    ) {
      return session;
    }

    const [row] = await this.c
      .get("db")
      .update(core_admin_sessions)
      .set({ expiresAt, lastSeen: now })
      .where(
        and(
          eq(core_admin_sessions.id, session.id),
          eq(core_admin_sessions.token, hashedToken),
          eq(core_admin_sessions.deviceId, session.deviceId),
          eq(core_admin_sessions.userId, session.user.id),
          gt(core_admin_sessions.expiresAt, now),
          lt(core_admin_sessions.lastSeen, now),
        ),
      )
      .returning(SESSION_COLUMNS);

    return row ? this.withUser(row, session.user) : null;
  }

  private async findActiveSession(
    hashedToken: string,
    deviceId: number,
    now: Date,
  ): Promise<AdminSession | null> {
    const row = await this.findSessionRow(
      and(
        eq(core_admin_sessions.token, hashedToken),
        eq(core_admin_sessions.deviceId, deviceId),
        gt(core_admin_sessions.expiresAt, now),
      ),
    );
    if (!row) return null;

    const user = await new UserModel().getUserById({
      id: row.userId,
      c: this.c,
    });

    return user ? this.withUser(row, user) : null;
  }

  private async findSessionRow(
    where: ReturnType<typeof and>,
  ): Promise<null | SessionRow> {
    const [row] = await this.c
      .get("db")
      .select(SESSION_COLUMNS)
      .from(core_admin_sessions)
      .where(where)
      .limit(1);

    return row ?? null;
  }

  private withUser(row: SessionRow, user: AdminSession["user"]): AdminSession {
    const { userId: _userId, ...rest } = row;

    return { ...rest, user };
  }

  /**
   * Starts an AdminCP session after a completed credential check (password or
   * user-verified passkey). The sign-in itself counts as recent
   * authentication.
   *
   * @throws `HTTPException(403)` when the user holds no admin access now.
   */
  async createSessionByUserId(userId: number) {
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
    const now = new Date();

    await this.c
      .get("db")
      .insert(core_admin_sessions)
      .values({
        createdAt: now,
        deviceId: device.id,
        expiresAt: initialAdminSessionExpiry(now.getTime(), this.policy),
        lastAuthenticatedAt: now,
        lastSeen: now,
        token: hashedToken,
        userId,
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
   * Reads the current AdminCP session. With `extend`, activity moves the idle
   * deadline on (throttled, and never past the absolute cap); a passive read
   * changes nothing. A session past any of its deadlines resolves to `null`
   * before anything is written.
   */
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

    const now = new Date();
    const cache = cacheStore(this.c);
    const cacheKey = adminSessionCacheKey(hashedToken, device.id);

    // Fast path: skip the session + user lookups for a session resolved on a
    // recent request. Admin status is still re-checked live below so a revoked
    // admin loses access immediately, not when the cache expires.
    const cachedEntry = await cache.getSystem<AdminSession>(cacheKey);
    const cached = cachedEntry ? reviveAdminSession(cachedEntry) : null;
    const resolved =
      cached ?? (await this.findActiveSession(hashedToken, device.id, now));
    const session =
      resolved && isAdminSessionLive(resolved, this.policy, now.getTime())
        ? resolved
        : null;

    if (!session) {
      if (cachedEntry) await cache.deleteSystem(cacheKey);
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

    let current: AdminSession | null = session;
    if (
      extend &&
      isAdminSessionExtensionDue({
        expiresAt: adminSessionEnd(session, this.policy),
        idleTimeoutMs: this.policy.idleMs,
        now: now.getTime(),
      })
    ) {
      current = await this.extendSession(session, hashedToken, now);
      if (!current) {
        // Nothing matched: revoked, signed out or extended further by another
        // request. The database decides which; the cache is not trusted.
        await cache.deleteSystem(cacheKey);
        current = await this.findActiveSession(hashedToken, device.id, now);
        if (
          !current ||
          !isAdminSessionLive(current, this.policy, now.getTime())
        ) {
          deleteAuthCookie(this.c, authorization.adminCookieName);

          return null;
        }
      }
    }

    if (cached && current === session) return current;

    // Cap the TTL to the session's remaining lifetime so an expired session is
    // never served from cache.
    const ttl = sessionCacheTtl(adminSessionEnd(current, this.policy));
    if (ttl > 0) await cache.setSystem(cacheKey, current, ttl);

    return current;
  }

  /**
   * Records a successful confirmation of identity on the same live session.
   * Does not extend the session or restart its lifetime. Applies only
   * forwards, so an older confirmation finishing late cannot replace a newer
   * one. Clears the cached resolution.
   *
   * @returns The row as written, or `null` when the session ended meanwhile.
   */
  async markAuthenticated({
    deviceId,
    id,
    now,
    userId,
  }: {
    deviceId: number;
    id: number;
    now: Date;
    userId: number;
  }): Promise<null | SessionRow> {
    const [row] = await this.c
      .get("db")
      .update(core_admin_sessions)
      .set({ lastAuthenticatedAt: now })
      .where(
        and(
          eq(core_admin_sessions.id, id),
          eq(core_admin_sessions.userId, userId),
          eq(core_admin_sessions.deviceId, deviceId),
          gt(core_admin_sessions.expiresAt, now),
          or(
            isNull(core_admin_sessions.lastAuthenticatedAt),
            lt(core_admin_sessions.lastAuthenticatedAt, now),
          ),
        ),
      )
      .returning(SESSION_COLUMNS);

    const token = getCookie(
      this.c,
      this.c.get("core").authorization.adminCookieName,
    );
    if (token) {
      await cacheStore(this.c).deleteSystem(
        adminSessionCacheKey(await hashSessionToken(token), deviceId),
      );
    }

    return row && isAdminSessionLive(row, this.policy, now.getTime())
      ? row
      : null;
  }

  /**
   * The authoritative state of one session, straight from the database: for
   * decisions a cached read must not make (sensitive writes, confirmation).
   * `null` when the row is gone, belongs to someone else, or has ended.
   */
  async readLiveSession({
    deviceId,
    id,
    userId,
  }: {
    deviceId: number;
    id: number;
    userId: number;
  }): Promise<null | SessionRow> {
    const row = await this.findSessionRow(
      and(
        eq(core_admin_sessions.id, id),
        eq(core_admin_sessions.userId, userId),
        eq(core_admin_sessions.deviceId, deviceId),
      ),
    );

    return row && isAdminSessionLive(row, this.policy, Date.now()) ? row : null;
  }

  private get policy() {
    return this.c.get("core").authorization.adminSession;
  }
}
