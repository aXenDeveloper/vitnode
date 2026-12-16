import { z } from "zod";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { serviceSecretSenderKey } from "@/lib/service-secrets.server";
import { loadCronHealth } from "@/modules/cron/lib/load-cron-health";

export const getCronHealthRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.cron.canView,
  route: {
    method: "get",
    description:
      "Report whether the cron scheduler is running its jobs on time",
    path: "/health",
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              active: z.boolean(),
              jobs: z.number(),
              lastRun: z.string().nullable(),
              nextRun: z.string().nullable(),
              overdueJobs: z.number(),
              secretRejected: z.boolean(),
              stale: z.boolean(),
            }),
          },
        },
        description: "Cron health",
      },
    },
  },
  handler: async c => {
    const health = await loadCronHealth(c.get("db"));

    return c.json(
      {
        active: c.get("core").hasCronAdapter,
        jobs: health.jobs,
        lastRun: health.lastRun?.toISOString() ?? null,
        nextRun: health.nextRun?.toISOString() ?? null,
        overdueJobs: health.overdueJobs,
        secretRejected: serviceSecretSenderKey("cron") === undefined,
        stale: health.stale,
      },
      200,
    );
  },
});
