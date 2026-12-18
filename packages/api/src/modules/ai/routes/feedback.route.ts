import { HTTPException } from "hono/http-exception";

import { buildAiFeedbackRoute } from "@/lib/ai/assist-routes";

export const aiFeedbackRoute = buildAiFeedbackRoute(
  "/runs/{id}/feedback",
  c => {
    const userId = c.get("admin")?.user.id ?? c.get("user")?.id;
    if (!userId) throw new HTTPException(401);
    return userId;
  },
);
