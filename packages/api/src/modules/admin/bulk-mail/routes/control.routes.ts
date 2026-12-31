import { z } from "@hono/zod-openapi";

import type { BulkMailRow } from "@/modules/bulk-mail/lib/sending";

import { buildRoute } from "@/builders";
import { writeAuditLog } from "@/lib/audit/write";
import { BULK_MAIL_STATUSES } from "@/lib/bulk-mail/const";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  cancelBulkMail,
  findBulkMail,
  pauseBulkMail,
  resumeBulkMail,
} from "@/modules/bulk-mail/lib/sending";

import {
  bulkMailErrorSchema,
  bulkMailIdParams,
  json,
} from "../bulk-mail.schema";
import { bulkMailAuditTarget } from "../lib/mail-view";

const responses = {
  200: json(
    z.object({ status: z.enum(BULK_MAIL_STATUSES) }),
    "The mail's new status",
  ),
  403: { description: "Access Denied" },
  404: json(bulkMailErrorSchema, "Bulk mail not found"),
  409: json(bulkMailErrorSchema, "The mail is not in a status this applies to"),
};

const controlRoute = <P extends string>({
  action,
  description,
  path,
  run,
}: {
  action: "bulk_mail.cancelled" | "bulk_mail.paused" | "bulk_mail.resumed";
  description: string;
  path: P;
  run: (
    c: Parameters<typeof findBulkMail>[0],
    id: number,
  ) => Promise<BulkMailRow | null>;
}) =>
  buildRoute({
    adminStaffPermission: coreStaffPermissions.admin.bulk_mail.canSend,
    route: {
      method: "post",
      path,
      description,
      request: { params: bulkMailIdParams },
      responses,
    },
    handler: async c => {
      const { id } = c.req.valid("param");
      const row = await run(c, id);
      if (!row) {
        return (await findBulkMail(c, id))
          ? c.json({ error: "invalid_status" }, 409)
          : c.json({ error: "not_found" }, 404);
      }

      await writeAuditLog(c, {
        action,
        metadata: { sentCount: row.sentCount, failedCount: row.failedCount },
        target: bulkMailAuditTarget(c, row),
      });

      return c.json({ status: row.status }, 200);
    },
  });

export const pauseBulkMailAdminRoute = controlRoute({
  action: "bulk_mail.paused",
  description:
    "Pause a sending bulk mail after the batch in flight (Admin only). Resume continues where it stopped",
  path: "/{id}/pause",
  run: pauseBulkMail,
});

export const resumeBulkMailAdminRoute = controlRoute({
  action: "bulk_mail.resumed",
  description:
    "Continue a paused bulk mail with the next recipient (Admin only)",
  path: "/{id}/resume",
  run: resumeBulkMail,
});

export const cancelBulkMailAdminRoute = controlRoute({
  action: "bulk_mail.cancelled",
  description:
    "Cancel a scheduled, sending or paused bulk mail for good (Admin only). Emails already handed to the provider stay sent",
  path: "/{id}/cancel",
  run: cancelBulkMail,
});
