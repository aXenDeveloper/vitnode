import { buildModule } from "@/builders";

import {
  expireRoleGrantsCron,
  remindRoleGrantsCron,
} from "./cron/role-grants.cron";
import { rolePromotionsCron } from "./cron/role-promotions.cron";
import { reconcileRolePurchasesCron } from "./cron/role-store.cron";
import { rolePaymentListeners } from "./lib/payment-listeners";
import { myMembershipsRoute } from "./routes/memberships.route";
import {
  roleCheckoutRoute,
  rolePurchaseStatusRoute,
  roleStoreRoute,
} from "./routes/store.route";

/**
 * Temporary roles, promotion rules and the role store on the public side:
 * the member's memberships, the store and its checkout, and the jobs that
 * expire, remind, promote and reconcile.
 */
export const rolesModule = buildModule({
  name: "roles",
  routes: [
    myMembershipsRoute,
    roleStoreRoute,
    roleCheckoutRoute,
    rolePurchaseStatusRoute,
  ],
  cronJobs: [
    expireRoleGrantsCron,
    remindRoleGrantsCron,
    rolePromotionsCron,
    reconcileRolePurchasesCron,
  ],
  events: rolePaymentListeners,
});
