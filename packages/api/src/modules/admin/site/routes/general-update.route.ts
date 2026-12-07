import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { dispatchSiteSettingsRevalidation } from "@/content/server/revalidate-bridge";
import { siteSettingsUpdatedEvent } from "@/events/site";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { zodSiteSettingsUpdate } from "@/lib/site-settings";
import {
  afterSiteSettingsSaved,
  saveSiteSettings,
  throwSiteSettingsSaveError,
} from "@/lib/site-settings.server";

import { zodSiteSettingsError, zodSiteSettingsSaved } from "../general.schema";

export const updateSiteSettingsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.site_settings.canManage,
  route: {
    method: "put",
    description:
      "Replace the General settings overrides in one save, against the revision the form was loaded at. Absent keys inherit the code defaults; `null` clears an optional text (Admin only).",
    path: "/general",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: zodSiteSettingsUpdate } },
      },
    },
    responses: {
      200: {
        content: { "application/json": { schema: zodSiteSettingsSaved } },
        description: "Saved, or nothing to save",
      },
      400: {
        content: { "application/json": { schema: zodSiteSettingsError } },
        description:
          "A referenced image is missing, private or of the wrong kind",
      },
      409: {
        content: { "application/json": { schema: zodSiteSettingsError } },
        description:
          "The settings were saved by someone else since the form loaded",
      },
    },
  },
  handler: async c => {
    const { overrides, revision } = c.req.valid("json");
    const admin = c.get("admin");
    if (!admin) throw new HTTPException(403);

    const result = await c.get("db").transaction(
      async tx =>
        await saveSiteSettings(c, tx, {
          overrides,
          revision,
          userId: admin.user.id,
        }),
    );
    if (result.status === "refused") {
      return throwSiteSettingsSaveError(result.error);
    }
    if (result.status === "unchanged") {
      return c.json({ changed: false, revision: result.revision }, 200);
    }

    await afterSiteSettingsSaved(
      c,
      result.revision,
      dispatchSiteSettingsRevalidation,
    );
    await c.get("events").emit(siteSettingsUpdatedEvent, {
      revision: result.revision,
      updatedById: admin.user.id,
    });

    return c.json({ changed: true, revision: result.revision }, 200);
  },
});
