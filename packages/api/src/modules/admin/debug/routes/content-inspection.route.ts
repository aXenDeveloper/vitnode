import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { buildRoute } from "@/builders";
import { inspectReferences } from "@/content/server/inspect-model";
import { findContentModel } from "@/content/server/model";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json } from "@/modules/openapi";

const link = z.object({
  column: z.string(),
  source: z.string(),
  target: z.string(),
  targetColumn: z.string(),
});
export const contentInspectionRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.system.canView,
  route: {
    method: "get",
    path: "/content/inspection",
    description:
      "Inspect a registered content schema and sample single-column foreign keys.",
    request: { query: z.object({ type: z.string().min(1).max(256) }) },
    responses: {
      200: json(
        z.object({
          contentTypeId: z.string(),
          pluginId: z.string(),
          table: z.string(),
          fields: z.array(
            z.object({
              name: z.string(),
              kind: z.string(),
              exposed: z.boolean(),
            }),
          ),
          links: z.array(link),
          checked: z.array(
            link.extend({ missing: z.number(), scanned: z.number() }),
          ),
        }),
        "Content schema and integrity sample",
      ),
    },
  },
  handler: async c => {
    const entry = findContentModel(
      c.get("core")?.contentModels ?? [],
      c.req.valid("query").type,
    );
    if (!entry) throw new HTTPException(404);
    c.header("Cache-Control", "private, no-store");
    return c.json(await inspectReferences(c, entry));
  },
});
