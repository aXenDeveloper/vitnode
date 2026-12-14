import { buildModule } from "@/builders";

import { legalCampaignWatchdogCron } from "./cron/campaign-watchdog.cron";
import {
  currentLegalDocumentRoute,
  legalChangesRoute,
  legalHistoryRoute,
  legalVersionRoute,
} from "./routes/documents.routes";
import {
  acceptTermsRoute,
  dismissPrivacyNoticeRoute,
  termsAcceptanceRoute,
} from "./routes/member.routes";
import { legalCampaignTask } from "./tasks/campaign.task";

/**
 * Public legal documents (Terms of Service, Privacy Policy): current text,
 * the effective and upcoming versions and comparisons, plus the member's
 * Terms acceptance and Privacy Policy notice dismissal. Literal paths are registered
 * before `/{kind}` so they never fall through to it.
 */
export const legalModule = buildModule({
  name: "legal",
  routes: [
    termsAcceptanceRoute,
    acceptTermsRoute,
    dismissPrivacyNoticeRoute,
    currentLegalDocumentRoute,
    legalHistoryRoute,
    legalVersionRoute,
    legalChangesRoute,
  ],
  cronJobs: [legalCampaignWatchdogCron],
  queueTasks: [legalCampaignTask],
});
