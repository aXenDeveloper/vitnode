import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { buildBulkMailEmail } from "@/lib/bulk-mail/render";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import {
  bulkMailErrorSchema,
  bulkMailPreviewSchema,
  json,
} from "../bulk-mail.schema";
import { filledBulkMailContent } from "../lib/mail-view";

export const previewBulkMailAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.bulk_mail.canView,
  route: {
    method: "post",
    path: "/preview",
    description:
      "Render a mail with the real email template in one language, addressed to the signed-in admin (Admin only). Unsaved content works too. The unsubscribe link points to the notification settings instead of a real token",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: bulkMailPreviewSchema } },
      },
    },
    responses: {
      200: json(
        z.object({ html: z.string(), subject: z.string() }),
        "Rendered email",
      ),
      403: { description: "Access Denied" },
      500: json(bulkMailErrorSchema, "No email adapter is configured"),
    },
  },
  handler: async c => {
    const admin = c.get("admin");
    if (!admin) throw new HTTPException(403);
    if (!c.get("core").email?.adapter) {
      return c.json({ error: "email_not_configured" }, 500);
    }

    const { body, kind, languageCode, subject } = c.req.valid("json");
    const built = await buildBulkMailEmail(c, {
      mail: { kind, ...filledBulkMailContent({ body, subject }) },
      mode: "preview",
      recipient: { ...admin.user, language: languageCode },
    });

    return c.json({ html: built.html, subject: built.subject }, 200);
  },
});
