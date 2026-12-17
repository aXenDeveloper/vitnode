import type { Context } from "hono";

import { and, eq, ne } from "drizzle-orm";

import { core_admin_sessions } from "@/database/admins";
import { core_sessions } from "@/database/sessions";
import { core_users } from "@/database/users";
import { DeviceModel } from "@/models/device";
import { PasswordModel } from "@/models/password";
import { SessionModel } from "@/models/session";
import { SessionAdminModel } from "@/models/session-admin";
import { revokeSessions } from "@/models/session-revoke";

import { requireSignedInUser } from "../../passkeys/lib/failure";

/**
 * The signed-in account of the AdminCP session (`admin`) or the normal one.
 *
 * @throws {HTTPException} 401 without that session.
 */
export const requireSessionUser = (c: Context, { admin }: { admin: boolean }) =>
  requireSignedInUser(admin ? (c.get("admin")?.user ?? null) : c.get("user"));

/**
 * How recent a sign-in must be to change two-factor settings of an account
 * that has no password.
 */
export const MFA_RECENT_AUTH_MS = 10 * 60_000;

export type IdentityProofError =
  | "invalid_password"
  | "password_required"
  | "reauthentication_required";

/**
 * Proves the person at the keyboard is the member, so a hijacked session
 * cannot change their second factor: the current password when the account
 * has one, otherwise a sign-in in this browser within the last 10 minutes.
 *
 * @returns why the proof failed, or `null` when it holds.
 */
export const proveIdentity = async (
  c: Context,
  {
    admin = false,
    password,
    userId,
  }: {
    /** Check the AdminCP session instead of the normal one. */
    admin?: boolean;
    password?: string;
    userId: number;
  },
): Promise<IdentityProofError | null> => {
  const [row] = await c
    .get("db")
    .select({ password: core_users.password })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);

  if (row?.password) {
    if (!password) return "password_required";

    return (await new PasswordModel().verifyPassword(password, row.password))
      ? null
      : "invalid_password";
  }

  const signedInAt = await (
    admin ? new SessionAdminModel(c) : new SessionModel(c)
  ).getLastAuthenticatedAt();

  return signedInAt === null ||
    Date.now() - signedInAt.getTime() > MFA_RECENT_AUTH_MS
    ? "reauthentication_required"
    : null;
};

/** Signs the member out of every device except this browser. */
export const revokeOtherDevices = async (
  c: Context,
  userId: number,
): Promise<void> => {
  const current = await new DeviceModel(c).getExistingDeviceId();
  if (!current) return;

  const db = c.get("db");
  const [sessions, adminSessions] = await Promise.all([
    db
      .selectDistinct({ deviceId: core_sessions.deviceId })
      .from(core_sessions)
      .where(
        and(
          eq(core_sessions.userId, userId),
          ne(core_sessions.deviceId, current.id),
        ),
      ),
    db
      .selectDistinct({ deviceId: core_admin_sessions.deviceId })
      .from(core_admin_sessions)
      .where(
        and(
          eq(core_admin_sessions.userId, userId),
          ne(core_admin_sessions.deviceId, current.id),
        ),
      ),
  ]);
  const deviceIds = new Set(
    [...sessions, ...adminSessions].map(({ deviceId }) => deviceId),
  );

  await Promise.all(
    Array.from(deviceIds, async deviceId =>
      revokeSessions(c, { deviceId, userId }),
    ),
  );
};
