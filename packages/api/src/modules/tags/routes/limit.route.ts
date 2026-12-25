import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { contentTagLimitOf } from "@/content/tags/server/limit";
import { json } from "@/modules/openapi";

export const tagLimitRoute = buildRoute({
  route: {
    method: "get",
    path: "/limit",
    description:
      "How many tags one record of a content type may carry on this site - the number every write checks, for a form that adds tags",
    request: {
      query: z.object({
        contentTypeId: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .openapi({ example: "forum.topic" }),
      }),
    },
    responses: {
      200: json(z.object({ max: z.number().int().positive() }), "The limit"),
      404: { description: "No such content type, or it has no `tags`" },
    },
  },
  handler: c => {
    const max = contentTagLimitOf(c, c.req.valid("query").contentTypeId);
    if (max === null) return c.text("Not found", 404);

    return c.json({ max }, 200);
  },
});
