import { buildModule } from "@/builders";

import { legalCampaignWatchdogCron } from "./cron/campaign-watchdog.cron";
import {
  currentLegalDocumentRoute,
  legalChangesRoute,
  legalHistoryRoute,
  legalLinksRoute,
  legalVersionRoute,
} from "./routes/documents.routes";
import { acceptTermsRoute, termsAcceptanceRoute } from "./routes/member.routes";
import { legalCampaignTask } from "./tasks/campaign.task";

/**
 * Public legal documents (Terms of Service, Privacy Policy): current text,
 * the effective and upcoming versions and comparisons, plus the member's
 * Terms acceptance. Literal paths are registered before `/{kind}` so they
 * never fall through to it.
 */
export const legalModule = buildModule({
  name: "legal",
  routes: [
    termsAcceptanceRoute,
    acceptTermsRoute,
    legalLinksRoute,
    currentLegalDocumentRoute,
    legalHistoryRoute,
    legalVersionRoute,
    legalChangesRoute,
  ],
  cronJobs: [legalCampaignWatchdogCron],
  queueTasks: [legalCampaignTask],
});
