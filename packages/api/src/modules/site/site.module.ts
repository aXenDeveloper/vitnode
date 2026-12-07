import { buildModule } from "@/builders";

import { siteBrandingCleanupCron } from "./cron/branding-cleanup.cron";
import { siteSettingsRoute } from "./routes/settings.route";
import { siteStatusRoute } from "./routes/status.route";

export const siteModule = buildModule({
  name: "site",
  routes: [siteStatusRoute, siteSettingsRoute],
  cronJobs: [siteBrandingCleanupCron],
});
