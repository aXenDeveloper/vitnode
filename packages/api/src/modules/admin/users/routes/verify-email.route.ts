import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users, core_users_confirm_emails } from "@/database/users";
import { userEmailVerifiedEvent } from "@/events/users";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { invalidateSessionCacheForUser } from "@/models/session-revoke";
import { json } from "@/modules/openapi";

import { assertCanEditAdminTarget } from "../lib/assert-edit-user-permission";
import { parseEntityId, userNotFoundResponse } from "../lib/target-user";

export const verifyEmailUserAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.users.canEdit,
  route: {
    method: "post",
    description: "Verify a user's email by id (Admin only)",
    path: "/{id}/verify-email",
    request: {
      params: z.object({
        id: z.string().openapi({ example: "1" }),
      }),
    },
    responses: {
      200: json(
        z.object({
          name: z.string(),
          emailVerified: z.boolean(),
        }),
        "Email verified",
      ),
      403: {
        description: "Access Denied",
      },
      404: userNotFoundResponse,
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const userId = parseEntityId(id);
    if (userId === null) {
      return c.json({ error: "User not found" }, 404);
    }

    const db = c.get("db");

    const [user] = await db
      .select({ emailVerified: core_users.emailVerified, id: core_users.id })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .limit(1);

    if (!user) {
      return c.json({ error: "User not found" }, 404);
    }

    await assertCanEditAdminTarget(c, userId);

    const updated = await db.transaction(async tx => {
      const [row] = await tx
        .update(core_users)
        .set({ emailVerified: true })
        .where(eq(core_users.id, user.id))
        .returning({
          email: core_users.email,
          name: core_users.name,
          emailVerified: core_users.emailVerified,
        });

      await tx
        .delete(core_users_confirm_emails)
        .where(eq(core_users_confirm_emails.userId, user.id));

      if (!user.emailVerified) {
        await writeAuditLog(
          c,
          {
            action: "user.email_verified",
            target: { id: user.id, label: row.name, type: "user" },
          },
          tx,
        );
      }

      return row;
    });
    if (!user.emailVerified) {
      await invalidateSessionCacheForUser(c, user.id);
      await c.get("events").emit(userEmailVerifiedEvent, {
        email: updated.email,
        userId: user.id,
      });
    }

    return c.json(
      { name: updated.name, emailVerified: updated.emailVerified },
      200,
    );
  },
});
