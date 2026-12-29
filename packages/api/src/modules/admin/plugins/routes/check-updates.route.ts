import { z } from "zod";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { runUpdateCheckFor } from "@/lib/updates/context";
import { json } from "@/modules/openapi";

const busySchema = z.object({
  status: z.enum(["cooldown", "disabled", "interrupted", "running"]),
  retryAfterSeconds: z.number().nullable(),
});

export const checkPluginUpdatesAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.plugins.canCheckUpdates,
  route: {
    method: "post",
    description:
      "Check core and every installed plugin for updates and security updates now. Shares its lease with the daily cron job.",
    path: "/updates/check",
    responses: {
      200: json(
        z.object({
          status: z.literal("completed"),
          sources: z.number(),
          failedSources: z.number(),
          components: z.number(),
          updates: z.number(),
          securityUpdates: z.number(),
        }),
        "The check finished",
      ),
      403: { description: "Access Denied" },
      409: json(
        busySchema,
        "A check is already running, checks are turned off, or the check stopped because this instance lost its lease",
      ),
      429: json(busySchema, "A manual check ran moments ago"),
    },
  },
  handler: async c => {
    if (!c.get("core").updates.enabled) {
      return c.json(
        { retryAfterSeconds: null, status: "disabled" as const },
        409,
      );
    }

    const outcome = await runUpdateCheckFor(c, { manual: true });

    if (outcome.status === "completed") {
      return c.json({ ...outcome.summary, status: "completed" as const }, 200);
    }

    if (outcome.status === "lease_lost") {
      return c.json(
        { retryAfterSeconds: null, status: "interrupted" as const },
        409,
      );
    }

    c.header("Retry-After", String(outcome.retryAfterSeconds));

    return outcome.reason === "running"
      ? c.json(
          {
            retryAfterSeconds: outcome.retryAfterSeconds,
            status: "running" as const,
          },
          409,
        )
      : c.json(
          {
            retryAfterSeconds: outcome.retryAfterSeconds,
            status: "cooldown" as const,
          },
          429,
        );
  },
});
