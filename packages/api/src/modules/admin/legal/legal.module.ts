import { buildModule } from "@/builders";

import {
  announceLegalAdminRoute,
  listLegalAcceptancesAdminRoute,
  listLegalDeliveriesAdminRoute,
  previewLegalEmailAdminRoute,
  retryLegalDeliveriesAdminRoute,
  saveLegalDraftAdminRoute,
  showLegalDraftAdminRoute,
  showLegalOverviewAdminRoute,
  showLegalVersionAdminRoute,
} from "./routes/legal.routes";
import { showMemberTermsAdminRoute } from "./routes/member.route";

/** AdminCP → System → Legal documents. Every route requires a `legal` staff permission. */
export const legalAdminModule = buildModule({
  name: "legal",
  routes: [
    // Literal first segment: registered before the `/{kind}/...` routes.
    showMemberTermsAdminRoute,
    showLegalOverviewAdminRoute,
    showLegalDraftAdminRoute,
    saveLegalDraftAdminRoute,
    previewLegalEmailAdminRoute,
    announceLegalAdminRoute,
    showLegalVersionAdminRoute,
    listLegalDeliveriesAdminRoute,
    retryLegalDeliveriesAdminRoute,
    listLegalAcceptancesAdminRoute,
  ],
});
