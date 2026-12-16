import type { Context } from "hono";

import {
  adminFreshUntil,
  adminSessionAbsoluteEnd,
  adminSessionEnd,
  resolveAdminSessionPolicy,
} from "@/lib/admin-session-policy";

/** The default policy: 15-minute idle, 8-hour cap, 5-minute freshness. */
export const TEST_ADMIN_SESSION_POLICY = resolveAdminSessionPolicy();

/**
 * A `core_admin_sessions` row for `userId`, signed in just now unless
 * `lastAuthenticatedAt` says otherwise (`null` for a row that never proved a
 * credential).
 */
export const adminSessionRow = (
  userId: number,
  {
    deviceId = 900,
    id = 900 + userId,
    lastAuthenticatedAt = new Date(),
    now = new Date(),
  }: {
    deviceId?: number;
    id?: number;
    lastAuthenticatedAt?: Date | null;
    now?: Date;
  } = {},
) => ({
  createdAt: now,
  deviceId,
  expiresAt: new Date(now.getTime() + TEST_ADMIN_SESSION_POLICY.idleMs),
  id,
  lastAuthenticatedAt,
  lastSeen: now,
  token: `admin-session-${id}`,
  userId,
});

/**
 * Both sessions a route test needs for `userId`: one signed in just now (id
 * `900 + userId`) and one that never proved a credential (id `800 + userId`),
 * which a request picks with the `x-test-admin-session: stale` header.
 */
export const adminSessionRows = (userId: number) => [
  adminSessionRow(userId),
  adminSessionRow(userId, { id: 800 + userId, lastAuthenticatedAt: null }),
];

/** Puts a row's state on the context, as `globalAdminMiddleware` does. */
export const setAdminSessionState = (
  c: Context,
  row: ReturnType<typeof adminSessionRow>,
): void => {
  c.set("adminSession", {
    absoluteExpiresAt: adminSessionAbsoluteEnd(row, TEST_ADMIN_SESSION_POLICY),
    deviceId: row.deviceId,
    expiresAt: adminSessionEnd(row, TEST_ADMIN_SESSION_POLICY),
    freshUntil: adminFreshUntil(row, TEST_ADMIN_SESSION_POLICY),
    id: row.id,
  });
};

/**
 * For a test app's context middleware: gives the signed-in admin (already set
 * with `c.set("admin", ...)`) the state of {@link adminSessionRow} for their
 * id, and the default policy on `core`. Put that row in the database too.
 */
// oxlint-disable-next-line typescript/no-explicit-any -- any test app context
export const useRecentAdminSession = (c: Context<any, any, any>): void => {
  const user = c.get("admin")?.user;
  if (!user) return;
  const core = c.get("core") ?? {};
  c.set("core", {
    ...core,
    authorization: {
      ...core.authorization,
      adminSession: TEST_ADMIN_SESSION_POLICY,
    },
  });
  const stale = c.req.header("x-test-admin-session") === "stale";
  setAdminSessionState(
    c as Context,
    adminSessionRow(
      user.id,
      stale ? { id: 800 + user.id, lastAuthenticatedAt: null } : {},
    ),
  );
};

/** The header that makes {@link useRecentAdminSession} pick the stale session. */
export const STALE_ADMIN_SESSION = { "x-test-admin-session": "stale" } as const;
