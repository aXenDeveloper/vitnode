import { z } from "@hono/zod-openapi";
import { and, eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_bulk_mails } from "@/database/bulk-mail";
import { bulkMailDeletedEvent } from "@/events/bulk-mail";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { findBulkMail } from "@/modules/bulk-mail/lib/sending";

import {
  bulkMailErrorSchema,
  bulkMailIdParams,
  json,
} from "../bulk-mail.schema";
import { bulkMailAuditTarget } from "../lib/mail-view";

export const deleteBulkMailAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.bulk_mail.canCreate,
  route: {
    method: "delete",
    path: "/{id}",
    description:
      "Delete a draft bulk mail (Admin only). Mails that were scheduled or sent stay as a record; cancel a scheduled one instead",
    request: { params: bulkMailIdParams },
    responses: {
      200: json(z.object({ id: z.number() }), "Draft deleted"),
      403: { description: "Access Denied" },
      404: json(bulkMailErrorSchema, "Bulk mail not found"),
      409: json(bulkMailErrorSchema, "Only drafts can be deleted"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const deleted = await c.get("db").transaction(async tx => {
      const [row] = await tx
        .delete(core_bulk_mails)
        .where(
          and(eq(core_bulk_mails.id, id), eq(core_bulk_mails.status, "draft")),
        )
        .returning({
          id: core_bulk_mails.id,
          kind: core_bulk_mails.kind,
          subject: core_bulk_mails.subject,
        });
      if (!row) return null;

      await writeAuditLog(
        c,
        { action: "bulk_mail.deleted", target: bulkMailAuditTarget(c, row) },
        tx,
      );

      return row;
    });

    if (!deleted) {
      return (await findBulkMail(c, id))
        ? c.json({ error: "not_editable" }, 409)
        : c.json({ error: "not_found" }, 404);
    }

    await c
      .get("events")
      .emit(bulkMailDeletedEvent, { kind: deleted.kind, mailId: id });

    return c.json({ id }, 200);
  },
});
