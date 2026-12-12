import { z } from "@hono/zod-openapi";
import { count, desc, eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_bulk_mail_failures } from "@/database/bulk-mail";
import { core_users } from "@/database/users";
import { BULK_MAIL_LIMITS } from "@/lib/bulk-mail/const";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import {
  bulkMailFailureSchema,
  bulkMailIdParams,
  json,
} from "../bulk-mail.schema";

export const bulkMailFailuresAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.bulk_mail.canView,
  route: {
    method: "get",
    path: "/{id}/failures",
    description:
      "Recipients the provider refused for a bulk mail, newest first, 50 per page, with the provider's error (Admin only)",
    request: {
      params: bulkMailIdParams,
      query: z.object({
        page: z.coerce.number().int().positive().max(10_000).optional(),
      }),
    },
    responses: {
      200: json(
        z.object({
          items: z.array(bulkMailFailureSchema),
          page: z.number(),
          pageSize: z.number(),
          total: z.number(),
        }),
        "Failed recipients",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const page = c.req.valid("query").page ?? 1;
    const pageSize = BULK_MAIL_LIMITS.failuresPageSize;
    const db = c.get("db");
    const where = eq(core_bulk_mail_failures.mailId, id);
    const [rows, [{ total }]] = await Promise.all([
      db
        .select({
          createdAt: core_bulk_mail_failures.createdAt,
          error: core_bulk_mail_failures.error,
          userId: core_bulk_mail_failures.userId,
          user: {
            email: core_users.email,
            id: core_users.id,
            name: core_users.name,
            nameCode: core_users.nameCode,
          },
        })
        .from(core_bulk_mail_failures)
        .leftJoin(core_users, eq(core_users.id, core_bulk_mail_failures.userId))
        .where(where)
        .orderBy(
          desc(core_bulk_mail_failures.createdAt),
          desc(core_bulk_mail_failures.userId),
        )
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      db.select({ total: count() }).from(core_bulk_mail_failures).where(where),
    ]);

    return c.json({ items: rows, page, pageSize, total }, 200);
  },
});
