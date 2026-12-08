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

/** AdminCP → System → Legal documents. Every route requires a `legal` staff permission. */
export const legalAdminModule = buildModule({
  name: "legal",
  routes: [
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
