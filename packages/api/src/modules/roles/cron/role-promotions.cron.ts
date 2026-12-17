import { buildCron } from "@/lib/cron";
import { runPromotionRules } from "@/lib/role-promotions/engine";

export const rolePromotionsCron = buildCron({
  name: "role-promotions",
  description:
    "Apply the promotion rules: promote members who match, and for sync rules take roles back from those who no longer do",
  schedule: "17 * * * *",
  handler: async c => {
    await runPromotionRules(c);
  },
});
