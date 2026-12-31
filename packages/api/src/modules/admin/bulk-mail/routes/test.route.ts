import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { writeAuditLog } from "@/lib/audit/write";
import { buildBulkMailEmail } from "@/lib/bulk-mail/render";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { sanitizeDeliveryError } from "@/lib/notifications/safe";
import { findBulkMail } from "@/modules/bulk-mail/lib/sending";

import {
  bulkMailErrorSchema,
  bulkMailIdParams,
  json,
} from "../bulk-mail.schema";
import { bulkMailAuditTarget, bulkMailSendError } from "../lib/mail-view";

export const testBulkMailAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.bulk_mail.canCreate,
  route: {
    method: "post",
    path: "/{id}/test",
    description:
      "Send the saved mail to the signed-in admin's own address, in the admin's language, with `[Test]` before the subject (Admin only). Delivered right away, not queued",
    request: { params: bulkMailIdParams },
    responses: {
      200: json(z.object({ email: z.string() }), "Test email sent"),
      400: json(bulkMailErrorSchema, "The mail has no complete language yet"),
      403: { description: "Access Denied" },
      404: json(bulkMailErrorSchema, "Bulk mail not found"),
      500: json(bulkMailErrorSchema, "No email adapter, or it failed"),
    },
  },
  handler: async c => {
    const admin = c.get("admin");
    if (!admin) throw new HTTPException(403);
    if (!c.get("core").email?.adapter) {
      return c.json({ error: "email_not_configured" }, 500);
    }

    const mail = await findBulkMail(c, c.req.valid("param").id);
    if (!mail) return c.json({ error: "not_found" }, 404);
    const error = bulkMailSendError(mail);
    if (error) return c.json({ error }, 400);

    const built = await buildBulkMailEmail(c, {
      mail,
      mode: "test",
      recipient: admin.user,
    });
    try {
      await c.get("email").deliver(built);
    } catch (deliveryError) {
      await c
        .get("log")
        .warn(
          `[Bulk mail] Test send of #${mail.id} failed: ${sanitizeDeliveryError(deliveryError)}`,
        );

      return c.json({ error: "delivery_failed" }, 500);
    }

    await writeAuditLog(c, {
      action: "bulk_mail.test_sent",
      target: bulkMailAuditTarget(c, mail),
    });

    return c.json({ email: admin.user.email }, 200);
  },
});
