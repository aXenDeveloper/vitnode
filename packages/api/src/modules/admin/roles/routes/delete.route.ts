import { z } from "@hono/zod-openapi";
import { and, eq, inArray } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_languages_words } from "@/database/languages";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import { roleDeletedEvent } from "@/events/roles";
import { roleAuditLabel } from "@/lib/audit/labels";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { disconnectSuspendedMembers } from "@/lib/moderation/sanctions/connections";
import { forEachSqlBatch } from "@/lib/sql-batches";
import { invalidateAllStaffPermissions } from "@/lib/staff-permission-cache";
import { invalidateSessionCacheForUsers } from "@/models/session-revoke";
import { assertCanAssignPrimaryRole } from "@/modules/admin/users/lib/assert-edit-user-permission";

import {
  assertCanManageAdminRole,
  assertCanRemoveRoleStaffEntries,
} from "../lib/assert-manage-admin-role";
import {
  assertCanDeleteRoleWithSanctions,
  lockRoleDeletion,
  planRoleDeletion,
} from "../lib/role-deletion";

/** How often a delete starts over because somebody joined the role meanwhile. */
const ATTEMPTS = 3;

type Outcome =
  | "changed"
  | "has_members"
  | "invalid_target"
  | "not_found"
  | { affectedUserIds: number[] };

export const deleteRoleAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canDelete,
  route: {
    method: "delete",
    description: "Delete a role by id (Admin only)",
    path: "/{id}",
    request: {
      params: z.object({
        id: z.string().openapi({ example: "1" }),
      }),
      query: z.object({
        // When the role still has members, they must be reassigned to this
        // role before it can be removed (see the handler for why).
        moveToRoleId: z.string().optional(),
      }),
    },
    responses: {
      200: {
        description: "Role deleted",
      },
      400: {
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
        description: "Role still has members or an invalid target was given",
      },
      403: {
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
        description:
          "Role cannot be deleted, or its members would get or lose restrictions the admin may not change. Nobody was moved",
      },
      404: {
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
        description: "Role not found",
      },
      409: {
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
        description:
          "`members_changed`: members kept joining the role meanwhile. Nobody was moved",
      },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { moveToRoleId } = c.req.valid("query");
    const db = c.get("db");

    const roleId = Number(id);
    if (!Number.isInteger(roleId)) {
      return c.json({ error: "Role not found" }, 404);
    }

    const [role] = await db
      .select({
        id: core_roles.id,
        protected: core_roles.protected,
        default: core_roles.default,
        root: core_roles.root,
        guest: core_roles.guest,
      })
      .from(core_roles)
      .where(eq(core_roles.id, roleId))
      .limit(1);

    if (!role) {
      return c.json({ error: "Role not found" }, 404);
    }

    // System roles are managed by the platform (root/guest access, the default
    // role for new sign-ups) and must always exist.
    if (role.protected || role.default || role.root || role.guest) {
      return c.json({ error: "This role cannot be deleted" }, 403);
    }

    // Deleting a role that grants admin access requires the elevated permission.
    await assertCanManageAdminRole(c, {
      roleId,
      permission: "can_delete_admin",
    });
    await assertCanRemoveRoleStaffEntries(c, roleId);

    const label = await roleAuditLabel(c, roleId);
    const requestedTarget =
      moveToRoleId === undefined ? null : Number(moveToRoleId);

    const attempt = async (): Promise<Outcome> => {
      // Members point at their primary role through a NOT NULL, RESTRICT
      // foreign key, so anyone in this role has to be moved elsewhere first.
      // Secondary roles and staff permission entries reference the role with
      // ON DELETE CASCADE, so those clean themselves up.
      let plan = await planRoleDeletion(db, { roleId, targetRoleId: null });
      let targetRoleId: null | number = null;
      if (plan.primaryIds.length > 0) {
        if (requestedTarget === null) return "has_members";
        if (!Number.isInteger(requestedTarget) || requestedTarget === roleId) {
          return "invalid_target";
        }

        const [target] = await db
          .select({ guest: core_roles.guest })
          .from(core_roles)
          .where(eq(core_roles.id, requestedTarget))
          .limit(1);
        if (!target || target.guest) return "invalid_target";

        targetRoleId = requestedTarget;
        plan = await planRoleDeletion(db, { roleId, targetRoleId });
      }
      // Refused here before anybody is locked. The transaction decides.
      await assertCanDeleteRoleWithSanctions(c, { plan, roleId });
      if (targetRoleId !== null) {
        await assertCanAssignPrimaryRole(c, targetRoleId);
      }

      return await db.transaction(async (tx): Promise<Outcome> => {
        const locked = await lockRoleDeletion(tx, {
          plan,
          roleId,
          targetRoleId,
        });
        if (!locked.exists) return "not_found";
        if (targetRoleId !== null && !locked.targetAssignable) {
          return "invalid_target";
        }

        const current = await planRoleDeletion(tx, { roleId, targetRoleId });
        const lockedIds = new Set(plan.changes.map(({ userId }) => userId));
        if (
          current.changes.some(({ userId }) => !lockedIds.has(userId)) ||
          (targetRoleId === null && current.primaryIds.length > 0)
        ) {
          return "changed";
        }
        const endedSanctions = await assertCanDeleteRoleWithSanctions(
          c,
          { plan: current, roleId },
          tx,
        );

        if (targetRoleId !== null) {
          const movedTo = targetRoleId;
          await forEachSqlBatch(current.primaryIds, 1, async page => {
            await tx
              .update(core_users)
              .set({ roleId: movedTo })
              .where(inArray(core_users.id, page));
            // A role cannot sit in both the primary and secondary slot for the
            // same user, so remove the now-duplicate secondary entries.
            await tx
              .delete(core_users_secondary_roles)
              .where(
                and(
                  eq(core_users_secondary_roles.roleId, movedTo),
                  inArray(core_users_secondary_roles.userId, page),
                ),
              );
          });
        }

        // Role names live in `core_languages_words`, so remove them here to
        // avoid leaving orphaned translations behind.
        await tx
          .delete(core_languages_words)
          .where(
            and(
              eq(core_languages_words.pluginCode, "core"),
              eq(core_languages_words.tableName, "core_roles"),
              eq(core_languages_words.variable, "name"),
              eq(core_languages_words.itemId, roleId),
            ),
          );

        await tx.delete(core_roles).where(eq(core_roles.id, roleId));

        await writeAuditLog(
          c,
          {
            action: "role.deleted",
            metadata: {
              movedMembers: current.primaryIds.length,
              ...(endedSanctions.length === 0 ? {} : { endedSanctions }),
              ...(targetRoleId === null ? {} : { movedToRoleId: targetRoleId }),
            },
            target: { id: roleId, label, type: "role" },
          },
          tx,
        );

        return { affectedUserIds: current.holderIds };
      });
    };

    let outcome = await attempt();
    for (let tries = 1; outcome === "changed" && tries < ATTEMPTS; tries++) {
      // Somebody joined the role meanwhile: start over with them included.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      outcome = await attempt();
    }
    switch (outcome) {
      case "changed":
        return c.json({ error: "members_changed" }, 409);
      case "has_members":
        return c.json({ error: "Role has assigned users" }, 400);
      case "invalid_target":
        return c.json({ error: "Invalid target role" }, 400);
      case "not_found":
        return c.json({ error: "Role not found" }, 404);
    }
    const { affectedUserIds } = outcome;

    // Every member of the deleted role was just reassigned, and the staff
    // entries that pointed at it are gone with it.
    await invalidateAllStaffPermissions(c);
    await invalidateSessionCacheForUsers(c, affectedUserIds);

    // The role they moved to may be suspended.
    await disconnectSuspendedMembers(c, affectedUserIds);

    await c.get("events").emit(roleDeletedEvent, { roleId });

    return c.body(null, 200);
  },
});
