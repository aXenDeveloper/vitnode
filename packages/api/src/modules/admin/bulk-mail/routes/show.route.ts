import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import {
  bulkMailDetailSchema,
  bulkMailErrorSchema,
  bulkMailIdParams,
  json,
} from "../bulk-mail.schema";
import { loadBulkMailDetail } from "../lib/mail-view";

export const showBulkMailAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.bulk_mail.canView,
  route: {
    method: "get",
    path: "/{id}",
    description:
      "One bulk mail with its content, audience and sending progress (Admin only)",
    request: { params: bulkMailIdParams },
    responses: {
      200: json(bulkMailDetailSchema, "Bulk mail"),
      403: { description: "Access Denied" },
      404: json(bulkMailErrorSchema, "Bulk mail not found"),
    },
  },
  handler: async c => {
    const detail = await loadBulkMailDetail(c, c.req.valid("param").id);
    if (!detail) return c.json({ error: "not_found" }, 404);

    return c.json(detail, 200);
  },
});
