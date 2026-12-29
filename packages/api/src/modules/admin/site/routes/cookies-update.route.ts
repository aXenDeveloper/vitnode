import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { siteCookiesUpdatedEvent } from "@/events/site";
import { zodCookieConsentSettingsUpdate } from "@/lib/cookie-consent";
import {
  afterCookieConsentSettingsSaved,
  loadPublicCookieConsentConfig,
  projectPublicCookieConsentConfig,
  saveCookieConsentSettings,
  throwCookieConsentSaveError,
} from "@/lib/cookie-consent.server";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import {
  zodCookieConsentAdminError,
  zodCookieConsentSaved,
} from "../cookies.schema";

export const updateCookieConsentAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.cookie_consent.canManage,
  route: {
    method: "put",
    description:
      "Save AdminCP → System → Cookies & privacy against the revision the form was loaded at: which registered integrations may run, the wording per language, the policy link and how long a choice lasts. Integrations and their code are registered in the app, never here (Admin only).",
    path: "/cookies",
    request: {
      body: {
        required: true,
        content: {
          "application/json": { schema: zodCookieConsentSettingsUpdate },
        },
      },
    },
    responses: {
      200: {
        content: { "application/json": { schema: zodCookieConsentSaved } },
        description: "Saved, or nothing to save",
      },
      400: {
        content: { "application/json": { schema: zodCookieConsentAdminError } },
        description: "An integration id no code registers",
      },
      409: {
        content: { "application/json": { schema: zodCookieConsentAdminError } },
        description: "Saved by someone else since the form loaded",
      },
    },
  },
  handler: async c => {
    const { revision, settings } = c.req.valid("json");
    const admin = c.get("admin");
    if (!admin) throw new HTTPException(403);

    const previousVersion = (await loadPublicCookieConsentConfig(c)).version;
    const result = await c.get("db").transaction(
      async tx =>
        await saveCookieConsentSettings(c, tx, {
          revision,
          settings,
          userId: admin.user.id,
        }),
    );
    if (result.status === "refused") {
      return throwCookieConsentSaveError(result.error);
    }
    if (result.status === "unchanged") {
      return c.json(
        {
          changed: false,
          policyVersion: previousVersion,
          revision: result.revision,
        },
        200,
      );
    }

    await afterCookieConsentSettingsSaved(c);
    const policyVersion = projectPublicCookieConsentConfig(c, {
      revision: result.revision,
      settings,
      updatedAt: null,
      updatedById: admin.user.id,
    }).version;
    await c.get("events").emit(siteCookiesUpdatedEvent, {
      enabledIntegrations: settings.enabledIntegrations,
      policyChanged: policyVersion !== previousVersion,
      policyVersion,
      revision: result.revision,
      updatedById: admin.user.id,
    });

    return c.json(
      { changed: true, policyVersion, revision: result.revision },
      200,
    );
  },
});
