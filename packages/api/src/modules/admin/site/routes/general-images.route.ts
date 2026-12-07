import { and, desc, eq, ilike, inArray } from "drizzle-orm";
import { z } from "zod";

import { buildRoute } from "@/builders";
import { core_files } from "@/database/files";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { SITE_SETTINGS_UPLOAD_MIME_TYPES } from "@/lib/site-settings";

import { zodSiteSettingsAdminImage } from "../general.schema";
import { adminImageOf } from "../lib/images";

const LIMIT = 48;

export const listSiteSettingsImagesAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.site_settings.canManage,
  route: {
    method: "get",
    description:
      "Public images in the file library the General screen can publish as branding, newest first (Admin only). Private files are never listed.",
    path: "/general/images",
    request: {
      query: z.object({ search: z.string().max(100).optional() }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ items: z.array(zodSiteSettingsAdminImage) }),
          },
        },
        description: "Eligible images",
      },
    },
  },
  handler: async c => {
    const { search } = c.req.valid("query");
    const term = search?.trim().replaceAll(/[\\%_]/g, "\\$&");
    const rows = await c
      .get("db")
      .select({
        id: core_files.id,
        key: core_files.key,
        metadata: core_files.metadata,
        mimeType: core_files.mimeType,
        name: core_files.name,
        size: core_files.size,
        visibility: core_files.visibility,
      })
      .from(core_files)
      .where(
        and(
          eq(core_files.visibility, "public"),
          inArray(core_files.mimeType, SITE_SETTINGS_UPLOAD_MIME_TYPES),
          term ? ilike(core_files.name, `%${term}%`) : undefined,
        ),
      )
      .orderBy(desc(core_files.createdAt), desc(core_files.id))
      .limit(LIMIT);

    return c.json({ items: rows.map(row => adminImageOf(c, row)) }, 200);
  },
});
