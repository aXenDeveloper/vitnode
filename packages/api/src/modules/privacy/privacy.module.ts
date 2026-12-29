import { buildModule } from "@/builders";

import { cookieConsentRetentionCron } from "./cron/records-retention.cron";
import { cookieConsentConfigRoute } from "./routes/config.route";
import {
  forgetCookieConsentRoute,
  showCookieConsentRoute,
  updateCookieConsentRoute,
} from "./routes/consent.routes";

/** Cookie preferences: the public config and this browser's decision. */
export const privacyModule = buildModule({
  name: "privacy",
  routes: [
    cookieConsentConfigRoute,
    showCookieConsentRoute,
    updateCookieConsentRoute,
    forgetCookieConsentRoute,
  ],
  cronJobs: [cookieConsentRetentionCron],
});
