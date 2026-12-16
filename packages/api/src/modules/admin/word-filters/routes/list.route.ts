import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { readWordFilters } from "@/lib/moderation/spam/settings";
import { json } from "@/modules/moderation/moderation.schema";

import { wordFilterSchema } from "../word-filters.schema";

export const listWordFiltersAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.word_filters.canView,
  route: {
    method: "get",
    path: "/",
    description:
      "Every word filter, oldest first, with its hit count (Admin only)",
    responses: {
      200: json(
        z.object({ filters: z.array(wordFilterSchema) }),
        "Word filters",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const rows = await readWordFilters(c);

    return c.json(
      {
        filters: rows.map(row => ({
          action: row.action,
          applyToProfiles: row.applyToProfiles,
          createdAt: row.createdAt,
          enabled: row.enabled,
          hits: row.hits,
          id: row.id,
          match: row.match,
          pattern: row.pattern,
          replacement: row.replacement,
        })),
      },
      200,
    );
  },
});
