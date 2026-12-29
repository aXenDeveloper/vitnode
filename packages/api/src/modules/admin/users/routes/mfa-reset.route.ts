import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users } from "@/database/users";
import { userMfaDisabledEvent } from "@/events/users";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { mfaDisabledNotification } from "@/lib/notifications/core-types";
import { deleteMfa, findMfa } from "@/models/mfa";
import { json } from "@/modules/openapi";

import { assertCanEditAdminTarget } from "../lib/assert-edit-user-permission";
import {
  findTargetUserId,
  USER_NOT_FOUND,
  userNotFoundResponse,
  zodTargetUserParams,
} from "../lib/target-user";

export const resetUserMfaAdminRoute = buildRoute({
  confirmIdentity: true,
  adminStaffPermission: coreStaffPermissions.admin.users.canResetMfa,
  route: {
    method: "delete",
    description:
      "Turn off a locked-out user's two-factor sign-in: deletes their authenticator secret, recovery codes and pending sign-in challenges. Audited; the user is notified (Admin only)",
    path: "/{id}/mfa",
    request: { params: zodTargetUserParams },
    responses: {
      200: json(z.object({ ok: z.literal(true) }), "Two-factor sign-in reset"),
      403: { description: "Access Denied" },
      404: userNotFoundResponse,
      409: json(
        z.object({ error: z.literal("not_enabled") }),
        "The user has no authenticator app to reset",
      ),
    },
  },
  handler: async c => {
    const userId = await findTargetUserId(c, c.req.valid("param").id);
    if (userId === null) return c.json(USER_NOT_FOUND, 404);

    await assertCanEditAdminTarget(c, userId);

    const db = c.get("db");
    const [user] = await db
      .select({
        mfaRotationState: core_users.mfaRotationState,
        name: core_users.name,
      })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .limit(1);
    // An imported authenticator that went missing keeps the user out, so it can
    // be reset too.
    if (user?.mfaRotationState !== "required" && !(await findMfa(c, userId))) {
      return c.json({ error: "not_enabled" as const }, 409);
    }

    await db.transaction(async tx => {
      await deleteMfa(tx, userId);
      await writeAuditLog(
        c,
        {
          action: "user.mfa_reset",
          target: { id: userId, label: user?.name ?? null, type: "user" },
        },
        tx,
      );
      await c.get("notifications").publish({
        actorId: null,
        data: { source: "admin" as const },
        idempotencyKey: `mfa-reset:${userId}:${Date.now()}`,
        recipients: [userId],
        tx,
        type: mfaDisabledNotification,
      });
    });
    await c
      .get("events")
      .emit(userMfaDisabledEvent, { source: "admin", userId });

    return c.json({ ok: true as const }, 200);
  },
});
