import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { dismissAnnouncement } from "@/lib/announcements/service";
import { json } from "@/modules/moderation/moderation.schema";
import { body } from "@/modules/moderation/warnings.schema";

export const dismissAnnouncementRoute = buildRoute({
  route: {
    method: "post",
    path: "/{id}/dismiss",
    description:
      "Hide a dismissible notice for the signed-in member until a material edit raises its revision. Guests keep dismissals in their browser session instead",
    request: {
      params: z.object({
        id: z.coerce.number().int().positive().max(2_147_483_647),
      }),
      ...body(
        z.object({ contentRevision: z.number().int().positive() }),
      ),
    },
    responses: {
      200: json(z.object({ id: z.number() }), "Dismissed"),
      400: json(z.object({ error: z.string() }), "Not dismissible"),
      401: { description: "Sign in first" },
      404: json(z.object({ error: z.string() }), "No such live notice"),
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) return c.json({ error: "unauthorized" }, 401);
    const { id } = c.req.valid("param");
    const { contentRevision } = c.req.valid("json");
    const result = await dismissAnnouncement(c, {
      contentRevision,
      id,
      userId: user.id,
    });
    if ("error" in result) {
      return result.error.status === 400
        ? c.json({ error: result.error.code }, 400)
        : c.json({ error: result.error.code }, 404);
    }

    return c.json(result.ok, 200);
  },
});
