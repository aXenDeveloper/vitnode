import { z } from "zod";

import { buildRoute } from "@/builders";
import { availableAiActions } from "@/lib/ai/available-actions";
import { json } from "@/modules/openapi";

export const availableAiActionsRoute = buildRoute({
  route: {
    method: "get",
    description: "The AI actions you may start.",
    path: "/available",
    responses: {
      200: json(
        z.object({ actions: z.array(z.string()) }),
        "Available action keys",
      ),
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) return c.json({ actions: [] }, 200);

    return c.json({ actions: await availableAiActions(c, user.id) }, 200);
  },
});
