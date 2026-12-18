import { buildAiStreamRoute } from "@/lib/ai/assist-routes";

export const assistStreamAiAdminRoute = buildAiStreamRoute(
  "/assist/stream",
  "Stream a registered AI text action for the signed-in admin.",
);
