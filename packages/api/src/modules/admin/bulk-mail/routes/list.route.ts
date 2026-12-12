import { z } from "@hono/zod-openapi";
import { count, desc } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_bulk_mails } from "@/database/bulk-mail";
import { BULK_MAIL_LIMITS } from "@/lib/bulk-mail/const";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import { bulkMailSummarySchema, json } from "../bulk-mail.schema";
import { toBulkMailSummary } from "../lib/mail-view";

export const listBulkMailsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.bulk_mail.canView,
  route: {
    method: "get",
    path: "/",
    description:
      "Bulk mails, newest first, 25 per page (Admin only). Includes drafts, scheduled, sending, sent and cancelled mails with their progress",
    request: {
      query: z.object({
        page: z.coerce.number().int().positive().max(10_000).optional(),
      }),
    },
    responses: {
      200: json(
        z.object({
          items: z.array(bulkMailSummarySchema),
          page: z.number(),
          pageSize: z.number(),
          total: z.number(),
        }),
        "Bulk mails",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const page = c.req.valid("query").page ?? 1;
    const pageSize = BULK_MAIL_LIMITS.listPageSize;
    const db = c.get("db");
    const [rows, [{ total }]] = await Promise.all([
      db
        .select()
        .from(core_bulk_mails)
        .orderBy(desc(core_bulk_mails.createdAt), desc(core_bulk_mails.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      db.select({ total: count() }).from(core_bulk_mails),
    ]);

    return c.json(
      { items: rows.map(toBulkMailSummary), page, pageSize, total },
      200,
    );
  },
});
