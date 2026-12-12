import { z } from "@hono/zod-openapi";
import { and, eq, inArray } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_bulk_mails } from "@/database/bulk-mail";
import { writeAuditLog } from "@/lib/audit/write";
import { countBulkMailAudience } from "@/lib/bulk-mail/audience";
import { BULK_MAIL_EDITABLE_STATUSES } from "@/lib/bulk-mail/const";
import { assertStaffPermission } from "@/lib/check-staff-permission";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { staffPermissionArgs } from "@/lib/staff-permissions";
import { findBulkMail, startBulkMail } from "@/modules/bulk-mail/lib/sending";

import {
  bulkMailErrorSchema,
  bulkMailIdParams,
  json,
} from "../bulk-mail.schema";
import { bulkMailAuditTarget, bulkMailSendError } from "../lib/mail-view";

const { bulk_mail } = coreStaffPermissions.admin;

export const sendBulkMailAdminRoute = buildRoute({
  adminStaffPermission: bulk_mail.canSend,
  route: {
    method: "post",
    path: "/{id}/send",
    description:
      "Send a draft or scheduled bulk mail now, or schedule it with a future `scheduledAt` (Admin only). Needs `bulk_mail:can_send`, and `can_send_notice` for a notice. Sending freezes the recipient count and queues the first batch",
    request: {
      params: bulkMailIdParams,
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              scheduledAt: z.iso
                .datetime({ offset: true })
                .optional()
                .openapi({ example: "2026-12-15T09:00:00.000Z" }),
            }),
          },
        },
      },
    },
    responses: {
      200: json(
        z.object({
          status: z.enum(["scheduled", "sending"]),
          totalRecipients: z.number().nullable(),
        }),
        "Scheduled or started",
      ),
      400: json(
        bulkMailErrorSchema,
        "Incomplete content, a missing notice reason, no recipients or a time in the past",
      ),
      403: { description: "Access Denied" },
      404: json(bulkMailErrorSchema, "Bulk mail not found"),
      409: json(bulkMailErrorSchema, "Already sending, sent or cancelled"),
      500: json(bulkMailErrorSchema, "No email adapter is configured"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { scheduledAt } = c.req.valid("json");
    const mail = await findBulkMail(c, id);
    if (!mail) return c.json({ error: "not_found" }, 404);
    if (mail.kind === "notice") {
      await assertStaffPermission(c, {
        ...staffPermissionArgs(bulk_mail.canSendNotice),
        type: "admin",
      });
    }
    if (!BULK_MAIL_EDITABLE_STATUSES.includes(mail.status)) {
      return c.json({ error: "invalid_status" }, 409);
    }
    if (!c.get("core").email?.adapter) {
      return c.json({ error: "email_not_configured" }, 500);
    }
    const error = bulkMailSendError(mail);
    if (error) return c.json({ error }, 400);

    const auditMetadata = {
      kind: mail.kind,
      ...(mail.kind === "notice" ? { noticeReason: mail.noticeReason } : {}),
    };

    if (scheduledAt !== undefined) {
      const at = new Date(scheduledAt);
      if (at.getTime() <= Date.now()) {
        return c.json({ error: "schedule_in_past" }, 400);
      }

      const scheduled = await c.get("db").transaction(async tx => {
        const [row] = await tx
          .update(core_bulk_mails)
          .set({ scheduledAt: at, status: "scheduled" })
          .where(
            and(
              eq(core_bulk_mails.id, id),
              inArray(core_bulk_mails.status, [...BULK_MAIL_EDITABLE_STATUSES]),
            ),
          )
          .returning({ id: core_bulk_mails.id });
        if (!row) return null;

        await writeAuditLog(
          c,
          {
            action: "bulk_mail.scheduled",
            metadata: { ...auditMetadata, scheduledAt },
            target: bulkMailAuditTarget(c, mail),
          },
          tx,
        );

        return row;
      });
      if (!scheduled) return c.json({ error: "invalid_status" }, 409);

      return c.json(
        { status: "scheduled" as const, totalRecipients: null },
        200,
      );
    }

    if ((await countBulkMailAudience(c, mail)) === 0) {
      return c.json({ error: "no_recipients" }, 400);
    }

    const started = await startBulkMail(c, id, BULK_MAIL_EDITABLE_STATUSES);
    if (!started) return c.json({ error: "invalid_status" }, 409);

    await writeAuditLog(c, {
      action: "bulk_mail.sent",
      metadata: {
        ...auditMetadata,
        totalRecipients: started.totalRecipients,
      },
      target: bulkMailAuditTarget(c, started),
    });

    return c.json(
      { status: "sending" as const, totalRecipients: started.totalRecipients },
      200,
    );
  },
});
