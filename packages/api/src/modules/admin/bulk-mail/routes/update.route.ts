import { z } from "@hono/zod-openapi";
import { and, eq, inArray } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_bulk_mails } from "@/database/bulk-mail";
import { bulkMailUpdatedEvent } from "@/events/bulk-mail";
import { writeAuditLog } from "@/lib/audit/write";
import { BULK_MAIL_EDITABLE_STATUSES } from "@/lib/bulk-mail/const";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { findBulkMail } from "@/modules/bulk-mail/lib/sending";

import {
  bulkMailErrorSchema,
  bulkMailIdParams,
  bulkMailInputSchema,
  json,
} from "../bulk-mail.schema";
import {
  bulkMailAuditTarget,
  bulkMailSaveError,
  filledBulkMailContent,
} from "../lib/mail-view";

export const updateBulkMailAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.bulk_mail.canCreate,
  route: {
    method: "patch",
    path: "/{id}",
    description:
      "Edit a draft or scheduled bulk mail (Admin only). A scheduled mail keeps its time; sending, sent and cancelled mails answer 409",
    request: {
      params: bulkMailIdParams,
      body: {
        required: true,
        content: {
          "application/json": { schema: bulkMailInputSchema.partial() },
        },
      },
    },
    responses: {
      200: json(z.object({ id: z.number() }), "Bulk mail updated"),
      400: json(bulkMailErrorSchema, "A notice without a reason"),
      403: { description: "Access Denied" },
      404: json(bulkMailErrorSchema, "Bulk mail not found"),
      409: json(bulkMailErrorSchema, "The mail can no longer be edited"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const mail = await findBulkMail(c, id);
    if (!mail) return c.json({ error: "not_found" }, 404);
    if (!BULK_MAIL_EDITABLE_STATUSES.includes(mail.status)) {
      return c.json({ error: "not_editable" }, 409);
    }

    const kind = body.kind ?? mail.kind;
    const noticeReason =
      kind === "notice"
        ? body.noticeReason === undefined
          ? mail.noticeReason
          : body.noticeReason
        : null;
    const error = bulkMailSaveError({ kind, noticeReason });
    if (error) return c.json({ error }, 400);

    const content = filledBulkMailContent({
      body: body.body ?? mail.body,
      subject: body.subject ?? mail.subject,
    });
    const saved = await c.get("db").transaction(async tx => {
      const [row] = await tx
        .update(core_bulk_mails)
        .set({
          audience: body.audience ?? mail.audience,
          body: content.body,
          kind,
          noticeReason,
          subject: content.subject,
        })
        .where(
          and(
            eq(core_bulk_mails.id, id),
            inArray(core_bulk_mails.status, [...BULK_MAIL_EDITABLE_STATUSES]),
          ),
        )
        .returning({
          id: core_bulk_mails.id,
          subject: core_bulk_mails.subject,
        });
      if (!row) return null;

      await writeAuditLog(
        c,
        {
          action: "bulk_mail.updated",
          metadata: {
            fields: Object.keys(body).sort(),
            kind,
            ...(kind === "notice" ? { noticeReason } : {}),
          },
          target: bulkMailAuditTarget(c, row),
        },
        tx,
      );

      return row;
    });
    if (!saved) return c.json({ error: "not_editable" }, 409);

    await c.get("events").emit(bulkMailUpdatedEvent, { kind, mailId: id });

    return c.json({ id }, 200);
  },
});
