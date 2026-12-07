import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users } from "@/database/users";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  readSiteSettingsFiles,
  readSiteSettingsRow,
  siteSettingsFileIds,
} from "@/lib/site-settings.server";

import { zodSiteSettingsAdmin } from "../general.schema";
import { adminImageOf } from "../lib/images";

export const showSiteSettingsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.site_settings.canManage,
  route: {
    method: "get",
    description:
      "The General settings as saved overrides with their revision, the images they reference and the API's own defaults (Admin only).",
    path: "/general",
    responses: {
      200: {
        content: { "application/json": { schema: zodSiteSettingsAdmin } },
        description: "General settings",
      },
    },
  },
  handler: async c => {
    // Straight from Postgres: the form must edit the revision that is stored,
    // never a cached copy of an older one.
    const db = c.get("db");
    const stored = await readSiteSettingsRow(db);
    const [files, [updatedBy]] = await Promise.all([
      readSiteSettingsFiles(db, siteSettingsFileIds(stored.overrides)),
      stored.updatedById === null
        ? Promise.resolve([])
        : db
            .select({
              id: core_users.id,
              name: core_users.name,
              nameCode: core_users.nameCode,
            })
            .from(core_users)
            .where(eq(core_users.id, stored.updatedById))
            .limit(1),
    ]);
    const { metadata } = c.get("core");

    return c.json(
      {
        apiDefaults: {
          description: metadata.description ?? null,
          shortTitle: metadata.shortTitle ?? null,
          title: metadata.title,
        },
        images: [...files.values()].map(file => adminImageOf(c, file)),
        overrides: stored.overrides,
        revision: stored.revision,
        updatedAt: stored.updatedAt,
        updatedBy: updatedBy ?? null,
      },
      200,
    );
  },
});
