import { buildCron } from "@/lib/cron";
import { isRoleStoreEnabled, reconcileRolePurchases } from "@/lib/role-store";

export const reconcileRolePurchasesCron = buildCron({
  name: "role-store-reconcile",
  description:
    "Give members the roles they paid for when a payment event was missed, and close purchases whose payment failed",
  schedule: "*/5 * * * *",
  handler: async c => {
    if (!isRoleStoreEnabled(c)) return;
    await reconcileRolePurchases(c);
  },
});
