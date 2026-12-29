import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { buildRoute } from "@/builders";
import { availableAiActions } from "@/lib/ai/available-actions";
import { json } from "@/modules/openapi";

export const availableAiActionsAdminRoute = buildRoute({
  route: {
    method: "get",
    description: "The AI actions you may start in the AdminCP.",
    path: "/assist/available",
    responses: {
      200: json(
        z.object({ actions: z.array(z.string()) }),
        "Available action keys",
      ),
    },
  },
  handler: async c => {
    const userId = c.get("admin")?.user.id;
    if (!userId) throw new HTTPException(403);

    return c.json({ actions: await availableAiActions(c, userId) }, 200);
  },
});
