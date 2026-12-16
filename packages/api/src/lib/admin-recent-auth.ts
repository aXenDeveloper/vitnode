import type { Context } from "hono";

import { count, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { core_users_passkeys } from "@/database/passkeys";
import { core_users } from "@/database/users";
import { isAdminAuthFresh } from "@/lib/admin-session-policy";
import { writeAuditLogBestEffort } from "@/lib/audit/write";
import { cacheStore } from "@/lib/cache";
import { SessionAdminModel } from "@/models/session-admin";

/** A sensitive change needs a recent confirmation of identity first. */
export const ADMIN_REAUTH_REQUIRED = "ADMIN_REAUTH_REQUIRED";
/** The password or passkey offered as confirmation was not accepted. */
export const ADMIN_REAUTH_FAILED = "ADMIN_REAUTH_FAILED";

/** How an administrator can confirm their identity. */
export type AdminReauthMethod = "passkey" | "password";

/**
 * The `403` body a stale session gets on a sensitive change. Nothing was
 * written: the client confirms identity and submits the same change again.
 */
export interface AdminReauthRequiredBody {
  code: typeof ADMIN_REAUTH_REQUIRED;
  /** Empty when the account has no usable method; then it cannot proceed. */
  methods: AdminReauthMethod[];
}

const noStore = { "cache-control": "no-store" } as const;

/** A `403` with a JSON body, through Hono's error path. */
export const jsonForbidden = (body: object): HTTPException =>
  new HTTPException(403, {
    res: new Response(JSON.stringify(body), {
      headers: { "content-type": "application/json", ...noStore },
      status: 403,
    }),
  });

/**
 * The confirmation methods this administrator can actually use: a password
 * when the account has one (as for AdminCP sign-in), a passkey when passkeys
 * are on and the account has at least one.
 */
export const adminReauthMethods = async (
  c: Context,
  userId: number,
): Promise<AdminReauthMethod[]> => {
  const db = c.get("db");
  const passkeysOn = c.get("core").authorization.passkeys?.enabled;
  const [[user], passkeys] = await Promise.all([
    db
      .select({ password: core_users.password })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .limit(1),
    passkeysOn
      ? db
          .select({ value: count() })
          .from(core_users_passkeys)
          .where(eq(core_users_passkeys.userId, userId))
      : Promise.resolve([{ value: 0 }]),
  ]);

  const methods: AdminReauthMethod[] = [];
  // AdminCP sign-in accepts a password even when member password sign-in is
  // off, so a confirmation follows the AdminCP rule, not the member one.
  if (user?.password) methods.push("password");
  if ((passkeys[0]?.value ?? 0) > 0) methods.push("passkey");

  return methods;
};

/**
 * Requires a recent confirmation of identity on the current AdminCP session
 * before a sensitive change. Call it after the route's own permission,
 * target and scope checks and before the first write, event, job or provider
 * call: a caller without permission is refused without being asked to
 * confirm, and a stale one has nothing committed.
 *
 * Reads only server-owned state, and always the database row - never a cached
 * session - so a confirmation in one request is seen by the next and a revoked
 * session is caught here. Grants no permission of its own.
 *
 * @throws `HTTPException(403)` with no body when the session is gone or
 * ended; with `{ code: "ADMIN_REAUTH_REQUIRED", methods }` when it is live
 * but its last credential check is not recent.
 */
export const assertRecentAdminAuth = async (c: Context): Promise<void> => {
  const user = c.get("admin")?.user;
  const state = c.get("adminSession");
  if (!(user && state)) throw new HTTPException(403);

  const row = await new SessionAdminModel(c).readLiveSession({
    deviceId: state.deviceId,
    id: state.id,
    userId: user.id,
  });
  if (!row) throw new HTTPException(403);

  const policy = c.get("core").authorization.adminSession;
  if (isAdminAuthFresh(row, policy, Date.now())) return;

  // Audited once a minute per administrator at most: a form retried in a loop
  // must not flood the Activity Logs.
  const auditKey = `admin-reauth:audit:required:${user.id}`;
  const cache = cacheStore(c);
  if (!(await cache.getSystem<boolean>(auditKey))) {
    await cache.setSystem(auditKey, true, 60);
    await writeAuditLogBestEffort(c, {
      action: "admin_session.reauth_required",
      metadata: { method: c.req.method, path: c.req.path },
      target: { id: user.id, label: user.name, type: "user" },
    });
  }

  const body: AdminReauthRequiredBody = {
    code: ADMIN_REAUTH_REQUIRED,
    methods: await adminReauthMethods(c, user.id),
  };
  throw jsonForbidden(body);
};
