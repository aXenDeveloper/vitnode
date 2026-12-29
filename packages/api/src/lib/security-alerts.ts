import type { Context } from "hono";

import { and, count as countRows, eq } from "drizzle-orm";
import { getCookie } from "hono/cookie";

import { core_admin_sessions } from "@/database/admins";
import { core_sessions, core_users_known_devices } from "@/database/sessions";
import {
  isAutomatedUserAgent,
  parseUserAgent,
} from "@/lib/api/parse-user-agent";
import { CONFIG } from "@/lib/config";
import { describeError } from "@/lib/error-details";
import { newDeviceSignInNotification } from "@/lib/notifications/core-types";
import { hashSessionToken } from "@/lib/session-token";
import { DeviceModel } from "@/models/device";

/**
 * Sends a security alert without ever failing the action it reports: a
 * password change must still sign out every device when the alert cannot be
 * sent. The failure is logged.
 */
export const sendSecurityAlert = async (
  c: Context,
  send: (notifications: Context["var"]["notifications"]) => Promise<unknown>,
): Promise<void> => {
  try {
    await send(c.get("notifications"));
  } catch (error) {
    await c
      .get("log")
      ?.error(`Could not send a security alert: ${describeError(error)}`);
  }
};

/** Open sessions of the member, on one device or on all of them. */
const countSessions = async (
  c: Context,
  table: typeof core_admin_sessions | typeof core_sessions,
  { deviceId, userId }: { deviceId?: number; userId: number },
): Promise<number> => {
  const [row] = await c
    .get("db")
    .select({ total: countRows() })
    .from(table)
    .where(
      and(
        eq(table.userId, userId),
        deviceId === undefined ? undefined : eq(table.deviceId, deviceId),
      ),
    );

  return row?.total ?? 0;
};

const knownDeviceHash = async (publicId: string): Promise<string> =>
  await hashSessionToken(`known-device:${publicId}`);

/** Reads the raw cookie: the device row behind it may be cleaned up by now. */
const arrivedDeviceId = (c: Context): string | undefined =>
  getCookie(c, c.get("core").authorization.deviceCookieName);

/**
 * The hash of this browser's device cookie when the member signed in from it
 * before, else `null`. Pass `0` for an unknown account: it takes the same query,
 * so the time it takes says nothing about whether the account exists.
 */
export const findKnownDevice = async (
  c: Context,
  userId: number,
): Promise<null | string> => {
  const deviceHash = await knownDeviceHash(arrivedDeviceId(c) ?? "");
  const [known] = await c
    .get("db")
    .select({ deviceHash: core_users_known_devices.deviceHash })
    .from(core_users_known_devices)
    .where(
      and(
        eq(core_users_known_devices.userId, userId),
        eq(core_users_known_devices.deviceHash, deviceHash),
      ),
    )
    .limit(1);

  return known?.deviceHash ?? null;
};

/**
 * Remembers the browser a member is signing in from, and alerts them when the
 * account never used it before. The very first browser of an account sends
 * nothing, and neither do scripts and headless browsers in development. Call it
 * before the new session exists.
 *
 * Never throws: a failed alert must not stop a sign-in. It is logged instead.
 */
export const trackSignInDevice = async (
  c: Context,
  userId: number,
): Promise<void> => {
  try {
    const db = c.get("db");
    // A browser signed out for a while gets a new device row and cookie, so
    // the cookie it arrived with is read before that happens.
    const arrivedWith = arrivedDeviceId(c);
    const device = await new DeviceModel(c).getOrCreateDeviceId();
    const deviceHash = await knownDeviceHash(device.publicId);
    const arrivedHash = arrivedWith
      ? await knownDeviceHash(arrivedWith)
      : deviceHash;

    const known = await db
      .select({ deviceHash: core_users_known_devices.deviceHash })
      .from(core_users_known_devices)
      .where(eq(core_users_known_devices.userId, userId));
    const isKnown = known.some(
      row => row.deviceHash === deviceHash || row.deviceHash === arrivedHash,
    );

    // Accounts older than this list have no known browsers yet, only sessions.
    const tables = [core_sessions, core_admin_sessions] as const;
    const openSessions = async (deviceId?: number) =>
      (
        await Promise.all(
          tables.map(async table =>
            countSessions(c, table, { deviceId, userId }),
          ),
        )
      ).reduce((sum, total) => sum + total, 0);
    const isNew =
      !isKnown &&
      (await openSessions(device.id)) === 0 &&
      (known.length > 0 || (await openSessions()) > 0);

    await db
      .insert(core_users_known_devices)
      .values({ deviceHash, userId })
      .onConflictDoUpdate({
        set: { lastSignInAt: new Date() },
        target: [
          core_users_known_devices.userId,
          core_users_known_devices.deviceHash,
        ],
      });
    if (arrivedHash !== deviceHash) {
      await db
        .delete(core_users_known_devices)
        .where(
          and(
            eq(core_users_known_devices.userId, userId),
            eq(core_users_known_devices.deviceHash, arrivedHash),
          ),
        );
    }
    if (!isNew) return;

    const userAgent = c.req.header("user-agent");
    // Browser tests start without cookies, so each run would alert the
    // developer. Production must alert whatever the user agent claims to be.
    if (CONFIG.node_development && isAutomatedUserAgent(userAgent)) return;

    const { browser, os } = parseUserAgent(userAgent);
    await c.get("notifications").publish({
      actorId: null,
      data: { device: `${browser}, ${os}`, ipAddress: c.get("ipAddress") },
      idempotencyKey: `new-device-sign-in:${userId}:${device.id}`,
      recipients: [userId],
      type: newDeviceSignInNotification,
    });
  } catch (error) {
    await c
      .get("log")
      ?.error(
        `Could not send the new device alert to user ${userId}: ${describeError(error)}`,
      );
  }
};
