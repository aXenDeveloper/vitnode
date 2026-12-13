import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { loadActiveBans } from "@/lib/moderation/ban-list.server";
import { findMatchingBan } from "@/lib/moderation/bans";
import { json } from "@/modules/moderation/moderation.schema";

import { banMatchSchema, checkBanSchema } from "../bans.schema";

export const checkBanAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.bans.canView,
  route: {
    method: "post",
    path: "/check",
    description:
      "Test an email address and/or an IP against the active ban list (Admin only): which entry, if any, would block signing up, signing in and writing. Counts no hits",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: checkBanSchema } },
      },
    },
    responses: {
      200: json(
        z.object({
          signUp: banMatchSchema,
          signIn: banMatchSchema,
          write: banMatchSchema,
        }),
        "The entry blocking each stage, or `null`",
      ),
      400: { description: "Neither an email nor an IP" },
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const subject = c.req.valid("json");
    const now = new Date();
    const rules = await loadActiveBans(c, now);
    const match = (stage: "sign_in" | "sign_up" | "write") => {
      const rule = findMatchingBan(rules, subject, stage, now);

      return rule
        ? { id: rule.id, kind: rule.kind, scope: rule.scope, value: rule.value }
        : null;
    };

    return c.json(
      {
        signUp: match("sign_up"),
        signIn: match("sign_in"),
        write: match("write"),
      },
      200,
    );
  },
});
