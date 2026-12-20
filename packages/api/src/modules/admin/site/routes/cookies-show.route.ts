import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users } from "@/database/users";
import {
  isCookieConsentIntegrationConfigured,
  projectPublicCookieConsentConfig,
  readCookieConsentSettingsRow,
} from "@/lib/cookie-consent.server";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import { zodCookieConsentAdmin } from "../cookies.schema";

export const showCookieConsentAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.cookie_consent.canView,
  route: {
    method: "get",
    description:
      "AdminCP → System → Cookies & privacy: the saved settings with their revision, every integration registered in code with whether it is enabled and configured, the active purposes and the current policy version (Admin only).",
    path: "/cookies",
    responses: {
      200: {
        content: { "application/json": { schema: zodCookieConsentAdmin } },
        description: "Cookie preferences settings",
      },
    },
  },
  handler: async c => {
    // Straight from Postgres: the form edits the revision that is stored.
    const db = c.get("db");
    const stored = await readCookieConsentSettingsRow(db);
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
    const config = projectPublicCookieConsentConfig(c, stored);
    const enabled = new Set(stored.settings.enabledIntegrations);
    c.header("cache-control", "private, no-store");

    return c.json(
      {
        revision: stored.revision,
        updatedAt: stored.updatedAt,
        updatedBy: updatedBy ?? null,
        settings: stored.settings,
        policyVersion: config.version,
        activePurposes: config.purposes.map(purpose => purpose.id),
        integrations: c
          .get("core")
          .cookieConsent.integrations.map(integration => ({
            ...integration.descriptor,
            purposes: [...integration.descriptor.purposes],
            events: [...integration.descriptor.events],
            storage: [...integration.descriptor.storage],
            enabled: enabled.has(integration.descriptor.id),
            configured: isCookieConsentIntegrationConfigured(c, integration),
            hasServerHandler: !!integration.handle,
          })),
      },
      200,
    );
  },
});
