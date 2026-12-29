import { buildModule } from "@/builders";

import {
  expireRoleGrantsCron,
  remindRoleGrantsCron,
} from "./cron/role-grants.cron";
import { rolePromotionsCron } from "./cron/role-promotions.cron";
import { myMembershipsRoute } from "./routes/memberships.route";

/**
 * Temporary roles and promotion rules on the public side: the member's
 * memberships, and the jobs that expire, remind and promote.
 */
export const rolesModule = buildModule({
  name: "roles",
  routes: [myMembershipsRoute],
  cronJobs: [expireRoleGrantsCron, remindRoleGrantsCron, rolePromotionsCron],
});
