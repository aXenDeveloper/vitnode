import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { core_admin_permissions } from "@/database/admins";
import { core_moderators_permissions } from "@/database/moderators";

export const tableByType = {
  admin: core_admin_permissions,
  moderator: core_moderators_permissions,
} as const;

export const findMutableStaffEntry = async (
  c: Context,
  type: keyof typeof tableByType,
  id: string,
) => {
  const entryId = Number(id);
  if (!Number.isInteger(entryId)) {
    return null;
  }

  const table = tableByType[type];
  const [entry] = await c
    .get("db")
    .select({
      protected: table.protected,
      userId: table.userId,
      roleId: table.roleId,
      unrestricted: table.unrestricted,
      permissions: table.permissions,
    })
    .from(table)
    .where(eq(table.id, entryId))
    .limit(1);

  if (!entry) {
    return null;
  }
  // Protected entries are managed by the system and cannot be edited or removed.
  if (entry.protected) {
    throw new HTTPException(403, { message: "Forbidden" });
  }
  return { entry, table, entryId };
};
