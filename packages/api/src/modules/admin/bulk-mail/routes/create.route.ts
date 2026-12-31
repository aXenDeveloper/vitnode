import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { core_bulk_mails } from "@/database/bulk-mail";
import { bulkMailCreatedEvent } from "@/events/bulk-mail";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import {
  bulkMailErrorSchema,
  bulkMailInputSchema,
  json,
} from "../bulk-mail.schema";
import {
  bulkMailAuditTarget,
  bulkMailSaveError,
  filledBulkMailContent,
} from "../lib/mail-view";

export const createBulkMailAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.bulk_mail.canCreate,
  route: {
    method: "post",
    path: "/",
    description:
      "Save a new bulk mail as a draft (Admin only). Nothing is sent until `POST /{id}/send`. A notice needs `noticeReason`",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: bulkMailInputSchema } },
      },
    },
    responses: {
      201: json(z.object({ id: z.number() }), "Draft created"),
      400: json(bulkMailErrorSchema, "A notice without a reason"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const body = c.req.valid("json");
    const error = bulkMailSaveError(body);
    if (error) return c.json({ error }, 400);

    const content = filledBulkMailContent(body);
    const adminId = c.get("admin")?.user.id ?? null;
    const created = await c.get("db").transaction(async tx => {
      const [row] = await tx
        .insert(core_bulk_mails)
        .values({
          audience: body.audience,
          body: content.body,
          createdById: adminId,
          kind: body.kind,
          noticeReason:
            body.kind === "notice" ? (body.noticeReason ?? null) : null,
          status: "draft",
          subject: content.subject,
        })
        .returning({
          id: core_bulk_mails.id,
          subject: core_bulk_mails.subject,
        });

      await writeAuditLog(
        c,
        {
          action: "bulk_mail.created",
          metadata: {
            kind: body.kind,
            ...(body.kind === "notice"
              ? { noticeReason: body.noticeReason }
              : {}),
          },
          target: bulkMailAuditTarget(c, row),
        },
        tx,
      );

      return row;
    });

    await c.get("events").emit(bulkMailCreatedEvent, {
      createdById: adminId,
      kind: body.kind,
      mailId: created.id,
    });

    return c.json({ id: created.id }, 201);
  },
});
