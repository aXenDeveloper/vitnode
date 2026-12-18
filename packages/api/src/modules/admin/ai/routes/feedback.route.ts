import { HTTPException } from "hono/http-exception";

import { buildAiFeedbackRoute } from "@/lib/ai/assist-routes";

export const aiFeedbackAdminRoute = buildAiFeedbackRoute(
  "/assist/runs/{id}/feedback",
  c => {
    const userId = c.get("admin")?.user.id;
    if (!userId) throw new HTTPException(403);
    return userId;
  },
);
