import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { countBulkMailAudience } from "@/lib/bulk-mail/audience";
import { BULK_MAIL_KINDS, zodBulkMailAudience } from "@/lib/bulk-mail/const";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import { json } from "../bulk-mail.schema";

export const bulkMailAudienceCountAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.bulk_mail.canView,
  route: {
    method: "post",
    path: "/audience-count",
    description:
      "How many members a mail of this kind and audience would reach right now (Admin only). Suspended members, accounts pending deletion and - for a newsletter - members without the opt-in are never counted",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              audience: zodBulkMailAudience,
              kind: z.enum(BULK_MAIL_KINDS),
            }),
          },
        },
      },
    },
    responses: {
      200: json(z.object({ total: z.number() }), "Matching members"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const total = await countBulkMailAudience(c, c.req.valid("json"));

    return c.json({ total }, 200);
  },
});
