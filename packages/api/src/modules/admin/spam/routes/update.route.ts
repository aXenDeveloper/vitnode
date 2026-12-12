import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { spamSettingsUpdatedEvent } from "@/events/spam";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  readSpamSettings,
  saveSpamSettings,
} from "@/lib/moderation/spam/settings";
import { json } from "@/modules/moderation/moderation.schema";

import { spamSettingsBody } from "../spam.schema";

export const updateSpamAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.spam_settings.canManage,
  route: {
    method: "put",
    path: "/",
    description:
      "Save the trust threshold, which checks the spam service runs and what a spam verdict does (Admin only)",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: spamSettingsBody } },
      },
    },
    responses: {
      200: json(spamSettingsBody, "Saved settings"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const admin = c.get("admin");
    if (!admin) throw new HTTPException(403);
    const values = c.req.valid("json");
    const {
      lastError: _error,
      lastErrorAt: _at,
      ...before
    } = await readSpamSettings(c);

    await saveSpamSettings(c, values);
    await writeAuditLog(c, {
      action: "spam_settings.updated",
      changes: auditDiff({ after: values, before }),
      target: { id: 1, label: null, type: "settings" },
    });
    await c
      .get("events")
      .emit(spamSettingsUpdatedEvent, { updatedById: admin.user.id });

    return c.json(values, 200);
  },
});
