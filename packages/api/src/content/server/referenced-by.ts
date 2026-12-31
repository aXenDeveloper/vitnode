import type { Context } from "hono";

import { and, eq } from "drizzle-orm";

import type { ContentId } from "../ids";

import { checkStaffPermission } from "../../lib/check-staff-permission";
import { CONTENT_PERMISSIONS } from "../const";
import { contentCollectionTableColumns } from "./advanced-tables";
import { contentDefinitionOf } from "./model";

/**
 * Advisory only. The caller has already checked delete permission on the
 * target. A source nobody on this staff account may read is never queried.
 */
export const referencedByVisibleContent = async (
  c: Context,
  targetType: string,
  id: ContentId,
) => {
  for (const { model, pluginId } of c.get("core")?.contentModels ?? []) {
    const source = contentDefinitionOf(model);
    const fields = Object.entries(source.fields).filter(
      ([, field]) => field.kind === "repeatable" && field.contentReference,
    );
    if (!fields.length) continue;

    const allowed = await checkStaffPermission(c, {
      type: "admin",
      plugin: pluginId,
      module: source.permissionModule,
      permission: CONTENT_PERMISSIONS.view,
    });
    if (!allowed) continue;

    for (const [name] of fields) {
      const table = model.advancedTables.repeatables[name];
      const columns = contentCollectionTableColumns(table);
      const [hit] = await c
        .get("db")
        .select({ id: columns.itemId })
        .from(table)
        .where(
          and(
            eq(columns.targetType, targetType),
            eq(columns.targetKey, String(id)),
          ),
        )
        .limit(1);
      if (hit) return true;
    }
  }

  return false;
};
