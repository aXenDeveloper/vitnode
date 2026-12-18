import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

export const zodSendTestEmailSchema = z.object({
  content: z.string().min(1).max(5000),
  subject: z.string().min(1).max(200),
  to: z.email(),
});

export const sendTestEmailDebugAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.system.canSendTestEmail,
  route: {
    method: "post",
    description:
      "Send a test email to verify that the email adapter is configured correctly.",
    path: "/send-test-email",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: zodSendTestEmailSchema,
          },
        },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ success: z.boolean() }),
          },
        },
        description: "Test email sent",
      },
      400: {
        description: "Email adapter not configured",
      },
    },
  },
  handler: async c => {
    // The adapter check gives a clear error instead of the generic 500 the
    // email model would otherwise throw when no provider is configured.
    if (!c.get("core").email?.adapter) {
      throw new HTTPException(400, {
        message: "Email provider not configured",
      });
    }

    const { to, subject, content } = c.req.valid("json");

    const { default: TestEmailTemplate } = await import("@/emails/test-email");
    await c.get("email").send({
      to,
      locale: "en",
      subject,
      content: props => TestEmailTemplate({ ...props, content }),
    });

    return c.json({ success: true });
  },
});
