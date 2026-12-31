import { z } from "@hono/zod-openapi";
import { and, eq, sql } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_profile_fields } from "@/database/profile-fields";
import {
  profileFieldArchivedEvent,
  profileFieldRestoredEvent,
} from "@/events/profile-fields";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  invalidateProfileFieldPages,
  readProfileFieldDefinition,
} from "@/lib/profile-fields/service.server";
import { json } from "@/modules/openapi";

import { errorSchema, idParams } from "../lib/definition-input";

const statusRoute = <TAction extends "archive" | "restore">(action: TAction) =>
  buildRoute({
    adminStaffPermission: coreStaffPermissions.admin.profile_fields.canManage,
    route: {
      method: "post",
      path: `/{id}/${action}`,
      description:
        action === "archive"
          ? "Archive a custom profile field (Admin only): hidden from members, profiles and exports of new answers, with every stored answer kept. The reversible default to deleting"
          : "Restore an archived custom profile field as disabled, with its answers (Admin only). Enable it to show it again",
      request: { params: idParams },
      responses: {
        200: json(z.object({ id: z.number().int() }), "Status changed"),
        403: { description: "Access Denied" },
        404: json(errorSchema, "Profile field not found"),
        409: json(
          errorSchema,
          "Already archived, not archived, or changed meanwhile",
        ),
      },
    },
    handler: async c => {
      const { id } = c.req.valid("param");
      const db = c.get("db");
      const current = await readProfileFieldDefinition(db, id);
      if (!current) return c.json({ error: "not_found" }, 404);
      const archived = current.status === "archived";
      if (archived === (action === "archive")) {
        return c.json({ error: archived ? "archived" : "not_archived" }, 409);
      }
      const status = action === "archive" ? "archived" : "disabled";

      const changed = await db.transaction(async tx => {
        const [row] = await tx
          .update(core_profile_fields)
          .set({ status, version: sql`${core_profile_fields.version} + 1` })
          .where(
            and(
              eq(core_profile_fields.id, id),
              eq(core_profile_fields.status, current.status),
            ),
          )
          .returning({ id: core_profile_fields.id });
        if (!row) return false;
        await writeAuditLog(
          c,
          {
            action:
              action === "archive"
                ? "profile_field.archived"
                : "profile_field.restored",
            changes: auditDiff({
              after: { status },
              before: { status: current.status },
            }),
            target: { id, label: current.key, type: "profile_field" },
          },
          tx,
        );

        return true;
      });
      if (!changed) return c.json({ error: "status_changed" }, 409);

      await invalidateProfileFieldPages();
      await c
        .get("events")
        .emit(
          action === "archive"
            ? profileFieldArchivedEvent
            : profileFieldRestoredEvent,
          { fieldId: id, key: current.key },
        );

      return c.json({ id }, 200);
    },
  });

export const archiveProfileFieldAdminRoute = statusRoute("archive");
export const restoreProfileFieldAdminRoute = statusRoute("restore");
