import type { Context } from "hono";

import { and, eq, gt, inArray } from "drizzle-orm";
import { getCookie } from "hono/cookie";

import { core_user_account_holds } from "@/database/account-holds";
import { core_push_subscriptions } from "@/database/push-subscriptions";
import { core_sessions } from "@/database/sessions";
import { core_users } from "@/database/users";
import {
  bindAuthProof,
  holdInForceSince,
  lockEligibleAccount,
} from "@/lib/account-holds/auth-state";
import { deleteAuthCookie, setAuthCookie } from "@/lib/auth-cookie";
import { cacheStore } from "@/lib/cache";
import { hashSessionToken } from "@/lib/session-token";
import { realtime } from "@/ws/registry";

import { DeviceModel } from "./device";
import { emitPushUnsubscribed } from "./notifications/push-unsubscribed";
import {
  reviveSessionUser,
  sessionCacheKey,
  sessionCacheTtl,
  type SessionUser,
} from "./session-cache";
import { UserModel } from "./user";
import { UserPresenceModel } from "./user-presence";

export class SessionModel {
  constructor(c: Context) {
    this.c = c;
  }
  protected readonly c: Context;

  /**
   * This request's session as the database has it now, or `null` once it
   * expired, was revoked or its account is on hold. Read on every signed-in
   * request, so a cached user can never outlive the session it came from.
   */
  private async findLiveSession() {
    const token = getCookie(
      this.c,
      this.c.get("core").authorization.cookieName,
    );
    if (!token) return null;

    const [device, hashedToken] = await Promise.all([
      new DeviceModel(this.c).getExistingDeviceId(),
      hashSessionToken(token),
    ]);
    if (!device) return null;

    const now = new Date();
    const [row] = await this.c
      .get("db")
      .select({
        expiresAt: core_sessions.expiresAt,
        holdId: core_user_account_holds.id,
        revision: core_users.authRevision,
        userId: core_sessions.userId,
      })
      .from(core_sessions)
      .innerJoin(core_users, eq(core_users.id, core_sessions.userId))
      .leftJoin(
        core_user_account_holds,
        and(
          eq(core_user_account_holds.userId, core_sessions.userId),
          holdInForceSince(now),
        ),
      )
      .where(
        and(
          eq(core_sessions.token, hashedToken),
          eq(core_sessions.deviceId, device.id),
          gt(core_sessions.expiresAt, now),
        ),
      )
      .limit(1);

    return {
      cacheKey: sessionCacheKey(hashedToken, device.id),
      session: row && !row.holdId ? row : null,
    };
  }

  /**
   * @param options.identityConfirmed The sign-in used a second factor, so
   * actions behind "confirm it's you" need no new code for a while.
   *
   * @throws {AccountHeldError} 403 while the account is on hold, or when the
   * sign-in began before a hold. No cookie is set.
   */
  async createSessionByUserId(
    userId: number,
    { identityConfirmed = false }: { identityConfirmed?: boolean } = {},
  ) {
    // Generate secure random bytes using Web Crypto API
    const randomBytes = new Uint8Array(64);
    crypto.getRandomValues(randomBytes);

    let token = "";
    for (const byte of randomBytes) {
      token += byte.toString(16).padStart(2, "0");
    }

    const device = await new DeviceModel(this.c).getOrCreateDeviceId();
    const hashedToken = await hashSessionToken(token);

    await this.c.get("db").transaction(async tx => {
      await lockEligibleAccount(this.c, tx, userId);
      await tx.insert(core_sessions).values({
        token: hashedToken,
        userId,
        expiresAt: new Date(
          Date.now() + this.c.get("core").authorization.cookie_expires,
        ),
        deviceId: device.id,
        identityConfirmedAt: identityConfirmed ? new Date() : null,
      });
    });

    setAuthCookie(this.c, this.c.get("core").authorization.cookieName, token, {
      expires:
        this.c.get("core").authorization.cookie_expires > 0
          ? new Date(
              Date.now() + this.c.get("core").authorization.cookie_expires,
            )
          : undefined,
    });

    return { token };
  }

  async deleteSession() {
    const token = getCookie(
      this.c,
      this.c.get("core").authorization.cookieName,
    );
    const device = await new DeviceModel(this.c).getExistingDeviceId();

    // Ensure both token and deviceId exist before proceeding
    if (!(token && device?.id)) {
      deleteAuthCookie(this.c, this.c.get("core").authorization.cookieName);

      return;
    }

    const hashedToken = await hashSessionToken(token);

    const deleted = await this.c
      .get("db")
      .delete(core_sessions)
      // Harden the query to ensure a user can only delete their own device's session
      .where(
        and(
          eq(core_sessions.token, hashedToken),
          eq(core_sessions.deviceId, device.id),
        ),
      )
      .returning({ userId: core_sessions.userId });

    await cacheStore(this.c).deleteSystem(
      sessionCacheKey(hashedToken, device.id),
    );

    for (const { userId } of deleted) {
      realtime.closeUserConnections(userId, device.id);
    }

    // Signing out turns push off in this browser for that member.
    const removedPush =
      deleted.length > 0
        ? await this.c
            .get("db")
            .delete(core_push_subscriptions)
            .where(
              and(
                inArray(
                  core_push_subscriptions.userId,
                  deleted.map(({ userId }) => userId),
                ),
                eq(core_push_subscriptions.deviceId, device.id),
              ),
            )
            .returning({
              id: core_push_subscriptions.id,
              userId: core_push_subscriptions.userId,
            })
        : [];
    await emitPushUnsubscribed(this.c, removedPush);

    // Only this session goes offline; the member's other devices stay online.
    await Promise.all(
      deleted.map(
        async ({ userId }) =>
          await new UserPresenceModel(this.c).removeSessions({
            tokenHashes: [hashedToken],
            userId,
          }),
      ),
    );

    deleteAuthCookie(this.c, this.c.get("core").authorization.cookieName);
  }

  /**
   * When the member last proved who they are in this browser: signing in, or
   * confirming with a second factor since. `null` without a session.
   */
  async getLastAuthenticatedAt(): Promise<Date | null> {
    const token = getCookie(
      this.c,
      this.c.get("core").authorization.cookieName,
    );
    if (!token) return null;

    const [row] = await this.c
      .get("db")
      .select({
        createdAt: core_sessions.createdAt,
        identityConfirmedAt: core_sessions.identityConfirmedAt,
      })
      .from(core_sessions)
      .where(eq(core_sessions.token, await hashSessionToken(token)))
      .limit(1);

    if (!row) return null;

    return row.identityConfirmedAt && row.identityConfirmedAt > row.createdAt
      ? row.identityConfirmedAt
      : row.createdAt;
  }

  async getUser() {
    const live = await this.findLiveSession();
    if (!live) return null;

    const { cacheKey, session } = live;
    if (!session) {
      deleteAuthCookie(this.c, this.c.get("core").authorization.cookieName);

      return null;
    }
    bindAuthProof(this.c, session.userId, { revision: session.revision });

    // Only the user's own record comes from the cache; whether there is a
    // session at all was just read from the database.
    const cache = cacheStore(this.c);
    const cached = await cache.getSystem<SessionUser>(cacheKey);
    if (cached?.id === session.userId) return reviveSessionUser(cached);

    const user = await new UserModel().getUserById({
      id: session.userId,
      c: this.c,
    });

    if (!user) return null;

    // Cap the TTL to the session's remaining lifetime so an expired session is
    // never served from cache.
    const ttl = sessionCacheTtl(session.expiresAt);
    if (ttl > 0) await cache.setSystem(cacheKey, user, ttl);

    return user;
  }

  /**
   * Whether this request's cookie still opens a session of `userId`. For a
   * connection that outlives its request, such as a WebSocket: touches neither
   * cookies nor cache.
   */
  async isLiveFor(userId: number): Promise<boolean> {
    return (await this.findLiveSession())?.session?.userId === userId;
  }
}
