import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { readImageSize } from "@/lib/image-size";
import {
  SITE_SETTINGS_FOLDER,
  SITE_SETTINGS_UPLOAD_LIMITS,
  SITE_SETTINGS_UPLOAD_MIME_TYPES,
} from "@/lib/site-settings";

import {
  zodSiteSettingsAdminImage,
  zodSiteSettingsError,
} from "../general.schema";
import { adminImageOf } from "../lib/images";

export const uploadSiteSettingsImageAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.site_settings.canManage,
  route: {
    method: "post",
    description:
      "Upload a branding image (logo, favicon or social image) to the file library as a public file, stored exactly as uploaded. Publishing it takes a save of the General settings (Admin only).",
    path: "/general/images",
    request: {
      body: {
        required: true,
        content: {
          "multipart/form-data": {
            schema: z.object({
              file: z
                .instanceof(File)
                .openapi({ format: "binary", type: "string" }),
            }),
          },
        },
      },
    },
    responses: {
      200: {
        content: { "application/json": { schema: zodSiteSettingsAdminImage } },
        description: "Stored image",
      },
      400: {
        content: { "application/json": { schema: zodSiteSettingsError } },
        description: "Not an accepted image, or too big",
      },
    },
  },
  handler: async c => {
    const admin = c.get("admin");
    if (!admin) throw new HTTPException(403);
    const { file } = c.req.valid("form");

    try {
      const size =
        file.type === "image/svg+xml" ||
        file.type === "image/x-icon" ||
        file.type === "image/vnd.microsoft.icon"
          ? null
          : readImageSize(
              new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer()),
            );
      const stored = await c.get("storage").upload({
        allowedMimeTypes: SITE_SETTINGS_UPLOAD_MIME_TYPES,
        file,
        folder: SITE_SETTINGS_FOLDER,
        keepFormat: true,
        maxBytes: SITE_SETTINGS_UPLOAD_LIMITS.imageMaxBytes,
        metadata: {
          source: "site-branding",
          ...(size ? { height: size.height, width: size.width } : {}),
        },
        userId: admin.user.id,
      });

      return c.json(
        adminImageOf(c, {
          id: stored.id,
          key: stored.key,
          metadata: size ? { ...size } : {},
          mimeType: stored.mimeType,
          name: stored.name,
          size: stored.size,
          visibility: "public",
        }),
        200,
      );
    } catch (error) {
      if (error instanceof HTTPException && error.status === 400) {
        return c.json(
          { code: "INVALID_UPLOAD" as const, message: error.message },
          400,
        );
      }
      throw error;
    }
  },
});
