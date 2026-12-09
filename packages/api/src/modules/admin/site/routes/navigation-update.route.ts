import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { dispatchSiteNavigationRevalidation } from "@/content/server/revalidate-bridge";
import { siteNavigationUpdatedEvent } from "@/events/site";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  normalizeSiteNavigationDocument,
  siteNavigationIssues,
  zodSiteNavigationUpdate,
} from "@/lib/site-navigation";
import {
  afterSiteNavigationSaved,
  saveSiteNavigation,
  throwSiteNavigationSaveError,
} from "@/lib/site-navigation.server";

import {
  zodSiteNavigationError,
  zodSiteNavigationSaved,
} from "../navigation.schema";

export const updateSiteNavigationAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.site_navigation.canManage,
  route: {
    method: "put",
    description:
      "Publish the header and mobile bottom bar together in one save, against the revision the form was loaded at. `document: null` restores the configured menus (Admin only).",
    path: "/navigation",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: zodSiteNavigationUpdate } },
      },
    },
    responses: {
      200: {
        content: { "application/json": { schema: zodSiteNavigationSaved } },
        description: "Saved, or nothing to save",
      },
      400: {
        content: { "application/json": { schema: zodSiteNavigationError } },
        description:
          "A row breaks a limit: a missing label in the default language, text over its hard limit, an unsupported link or icon, or too many rows",
      },
      409: {
        content: { "application/json": { schema: zodSiteNavigationError } },
        description:
          "The menus were saved by someone else since the form loaded",
      },
    },
  },
  handler: async c => {
    const { document: input, revision } = c.req.valid("json");
    const admin = c.get("admin");
    if (!admin) throw new HTTPException(403);

    const document =
      input === null ? null : normalizeSiteNavigationDocument(input);
    if (document) {
      const issues = siteNavigationIssues(document, {
        defaultLocale: c.get("core").i18n.defaultLocale,
      });
      if (issues.length > 0) {
        return throwSiteNavigationSaveError({ issues, reason: "invalid" });
      }
    }

    const result = await c.get("db").transaction(
      async tx =>
        await saveSiteNavigation(c, tx, {
          document,
          revision,
          userId: admin.user.id,
        }),
    );
    if (result.status === "refused") {
      return throwSiteNavigationSaveError(result.error);
    }
    if (result.status === "unchanged") {
      return c.json({ changed: false, revision: result.revision }, 200);
    }

    await afterSiteNavigationSaved(
      c,
      { previous: result.before.revision, revision: result.revision },
      dispatchSiteNavigationRevalidation,
    );
    await c.get("events").emit(siteNavigationUpdatedEvent, {
      mode: document === null ? "inherit" : "override",
      revision: result.revision,
      updatedById: admin.user.id,
    });

    return c.json({ changed: true, revision: result.revision }, 200);
  },
});
