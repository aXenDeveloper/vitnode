import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users } from "@/database/users";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { readSiteNavigationRow } from "@/lib/site-navigation.server";

import { zodSiteNavigationAdmin } from "../navigation.schema";

export const showSiteNavigationAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.site_navigation.canManage,
  route: {
    method: "get",
    description:
      "The published header and mobile bottom bar, or `null` while the configured menus apply, with the revision to save against (Admin only).",
    path: "/navigation",
    responses: {
      200: {
        content: { "application/json": { schema: zodSiteNavigationAdmin } },
        description: "Navigation",
      },
    },
  },
  handler: async c => {
    // Straight from Postgres: the form must edit the revision that is stored,
    // never a cached copy of an older one.
    const db = c.get("db");
    const stored = await readSiteNavigationRow(db);
    const [updatedBy] =
      stored.updatedById === null
        ? []
        : await db
            .select({
              id: core_users.id,
              name: core_users.name,
              nameCode: core_users.nameCode,
            })
            .from(core_users)
            .where(eq(core_users.id, stored.updatedById))
            .limit(1);

    return c.json(
      {
        document: stored.document,
        revision: stored.revision,
        updatedAt: stored.updatedAt,
        updatedBy: updatedBy ?? null,
      },
      200,
    );
  },
});
