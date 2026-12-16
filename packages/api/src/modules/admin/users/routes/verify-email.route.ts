import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users, core_users_confirm_emails } from "@/database/users";
import { userEmailVerifiedEvent } from "@/events/users";
import { assertRecentAdminAuth } from "@/lib/admin-recent-auth";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { invalidateSessionCacheForUser } from "@/models/session-revoke";

import { assertCanEditAdminTarget } from "../lib/assert-edit-user-permission";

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
      200: {
        content: {
          "application/json": {
            schema: z.object({
              name: z.string(),
              emailVerified: z.boolean(),
            }),
          },
        },
        description: "Email verified",
      },
      403: {
        description: "Access Denied",
      },
      404: {
        content: {
          "application/json": {
            schema: z.object({
              error: z.string(),
            }),
          },
        },
        description: "User not found",
      },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const userId = Number(id);
    if (!Number.isInteger(userId)) {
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
    // Only an actual change needs a confirmation: re-verifying a verified
    // address writes nothing an attacker could use.
    if (!user.emailVerified) await assertRecentAdminAuth(c);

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
