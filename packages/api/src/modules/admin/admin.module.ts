import { buildModule } from "@/builders";

import { activityLogsAdminModule } from "./activity-logs/activity-logs.module";
import { advancedAdminModule } from "./advanced/advanced.module";
import { aiAdminModule } from "./ai/ai.module";
import { analyticsAdminModule } from "./analytics/analytics.module";
import { dashboardAdminModule } from "./dashboard/dashboard.module";
import { debugAdminModule } from "./debug/debug.module";
import { filesAdminModule } from "./files/files.module";
import { legalAdminModule } from "./legal/legal.module";
import { mfaAdminModule } from "./mfa/mfa.module";
import { notificationsAdminModule } from "./notifications/notifications.module";
import { pluginsAdminModule } from "./plugins/plugins.module";
import { profileFieldsAdminModule } from "./profile-fields/profile-fields.module";
import { reactionsAdminModule } from "./reactions/reactions.module";
import { reportReasonsAdminModule } from "./report-reasons/report-reasons.module";
import { roleGrantsAdminModule } from "./role-grants/role-grants.module";
import { rolePromotionsAdminModule } from "./role-promotions/role-promotions.module";
import { rolesAdminModule } from "./roles/roles.module";
import { sessionAdminRoute } from "./routes/session.route";
import { siteAdminModule } from "./site/site.module";
import { staffAdminModule } from "./staff/staff.module";
import { tagsAdminModule } from "./tags/tags.module";
import { usersAdminModule } from "./users/users.module";
import { warningsAdminModule } from "./warnings/warnings.module";
import { wordFiltersAdminModule } from "./word-filters/word-filters.module";

export const adminModule = buildModule({
  name: "admin",
  routes: [sessionAdminRoute],
  modules: [
    activityLogsAdminModule,
    aiAdminModule,
    analyticsAdminModule,
    mfaAdminModule,
    usersAdminModule,
    rolesAdminModule,
    roleGrantsAdminModule,
    rolePromotionsAdminModule,
    staffAdminModule,
    debugAdminModule,
    advancedAdminModule,
    filesAdminModule,
    dashboardAdminModule,
    notificationsAdminModule,
    pluginsAdminModule,
    profileFieldsAdminModule,
    reactionsAdminModule,
    reportReasonsAdminModule,
    warningsAdminModule,
    siteAdminModule,
    legalAdminModule,
    wordFiltersAdminModule,
    tagsAdminModule,
  ],
  cronJobs: [],
});
