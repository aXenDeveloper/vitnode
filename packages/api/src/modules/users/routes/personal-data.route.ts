import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { json } from "@/modules/openapi";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

export const personalDataExportRoute = buildRoute({
  confirmIdentity: true,
  route: {
    method: "get",
    description:
      "Everything the site stores about the signed-in member, from core and every plugin's `personalData.export` (GDPR Art. 15 and 20), as JSON keyed by plugin id.",
    path: "/me/personal-data",
    responses: {
      200: json(
        z.object({
          exportedAt: z.date(),
          plugins: z.record(z.string(), z.record(z.string(), z.unknown())),
          userId: z.number().int(),
        }),
        "The member's data",
      ),
      401: { description: "Unauthorized" },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));

    const plugins: Record<string, Record<string, unknown>> = {};
    for (const entry of c.get("core").personalData) {
      if (!entry.export) continue;
      // One plugin at a time: core's export alone runs many queries at once.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      plugins[entry.pluginId] = await entry.export({ c, userId: user.id });
    }

    c.header("Cache-Control", "no-store");

    return c.json({ exportedAt: new Date(), plugins, userId: user.id }, 200);
  },
});
