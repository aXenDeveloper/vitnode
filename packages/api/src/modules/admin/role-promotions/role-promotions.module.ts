import { buildModule } from "@/builders";

import { promotionCriteriaAdminRoute } from "./routes/criteria.route";
import { listPromotionRulesAdminRoute } from "./routes/list.route";
import {
  createPromotionRuleAdminRoute,
  deletePromotionRuleAdminRoute,
  reorderPromotionRulesAdminRoute,
  updatePromotionRuleAdminRoute,
} from "./routes/mutations.route";
import {
  explainPromotionRuleAdminRoute,
  previewPromotionRuleAdminRoute,
  promotionRuleHistoryAdminRoute,
  runPromotionRuleAdminRoute,
} from "./routes/tools.route";

/** The AdminCP "Promotions" tab. */
export const rolePromotionsAdminModule = buildModule({
  name: "role-promotions",
  routes: [
    promotionCriteriaAdminRoute,
    listPromotionRulesAdminRoute,
    reorderPromotionRulesAdminRoute,
    previewPromotionRuleAdminRoute,
    explainPromotionRuleAdminRoute,
    createPromotionRuleAdminRoute,
    updatePromotionRuleAdminRoute,
    deletePromotionRuleAdminRoute,
    runPromotionRuleAdminRoute,
    promotionRuleHistoryAdminRoute,
  ],
});
