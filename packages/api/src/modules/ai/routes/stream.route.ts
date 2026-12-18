import { buildAiStreamRoute } from "@/lib/ai/assist-routes";

export const streamAiRoute = buildAiStreamRoute(
  "/stream",
  "Stream a registered AI text action for the signed-in user.",
);
