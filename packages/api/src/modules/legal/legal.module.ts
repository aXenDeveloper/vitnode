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
  myLegalRecordsRoute,
  termsAcceptanceRoute,
} from "./routes/member.routes";
import { legalCampaignTask } from "./tasks/campaign.task";

/**
 * Public legal documents (Terms of Service, Privacy Policy): current text,
 * permanent version links, history and comparisons, plus the member's
 * acceptance, notice dismissal and records. Literal paths are registered
 * before `/{kind}` so they never fall through to it.
 */
export const legalModule = buildModule({
  name: "legal",
  routes: [
    myLegalRecordsRoute,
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
