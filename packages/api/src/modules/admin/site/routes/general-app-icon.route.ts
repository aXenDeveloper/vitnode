import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import { zodSiteAppIconUpload, zodSiteSettingsError } from "../general.schema";
import { AppIconRejected, storeSiteAppIcons } from "../lib/app-icon";

const binary = z.instanceof(File).openapi({ format: "binary", type: "string" });

export const uploadSiteAppIconAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.site_settings.canManage,
  route: {
    method: "post",
    description:
      "Upload the two PWA icon sizes the AdminCP generated from one square image: a 192x192 and a 512x512 PNG. Both are checked by their bytes - PNG signature, exact size, byte limit - and stored together or not at all. Publishing them takes a save of the General settings (Admin only).",
    path: "/general/app-icon",
    request: {
      body: {
        required: true,
        content: {
          "multipart/form-data": {
            schema: z.object({ icon192: binary, icon512: binary }),
          },
        },
      },
    },
    responses: {
      200: {
        content: { "application/json": { schema: zodSiteAppIconUpload } },
        description: "Stored icons",
      },
      400: {
        content: { "application/json": { schema: zodSiteSettingsError } },
        description: "Not a PNG of the exact size, or too big",
      },
    },
  },
  handler: async c => {
    const admin = c.get("admin");
    if (!admin) throw new HTTPException(403);
    const { icon192, icon512 } = c.req.valid("form");

    try {
      const stored = await storeSiteAppIcons(c, {
        icon192,
        icon512,
        userId: admin.user.id,
      });

      return c.json(stored, 200);
    } catch (error) {
      if (error instanceof AppIconRejected) {
        return c.json(
          { code: "INVALID_UPLOAD" as const, message: error.message },
          400,
        );
      }
      throw error;
    }
  },
});
