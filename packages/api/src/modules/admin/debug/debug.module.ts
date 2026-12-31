import { buildModule } from "@/builders";

import { clearSearchDebugAdminRoute } from "./routes/clear-search.route";
import { contentInspectionRoute } from "./routes/content-inspection.route";
import { contentStatusDebugAdminRoute } from "./routes/content-status.route";
import { integrationsDebugAdminRoute } from "./routes/integrations.route";
import { logsDebugAdminRoute } from "./routes/logs.route";
import { queueDebugAdminRoute } from "./routes/queue.route";
import { rebuildSearchDebugAdminRoute } from "./routes/rebuild-search.route";
import { searchStatusDebugAdminRoute } from "./routes/search-status.route";
import { sendTestEmailDebugAdminRoute } from "./routes/send-test-email.route";
import { sendTestPushDebugAdminRoute } from "./routes/send-test-push.route";
import { testAiDebugAdminRoute } from "./routes/test-ai.route";
import { testStorageUploadDebugAdminRoute } from "./routes/test-storage-upload.route";

export const debugAdminModule = buildModule({
  name: "debug",
  routes: [
    logsDebugAdminRoute,
    integrationsDebugAdminRoute,
    queueDebugAdminRoute,
    searchStatusDebugAdminRoute,
    rebuildSearchDebugAdminRoute,
    clearSearchDebugAdminRoute,
    contentStatusDebugAdminRoute,
    contentInspectionRoute,
    sendTestEmailDebugAdminRoute,
    sendTestPushDebugAdminRoute,
    testAiDebugAdminRoute,
    testStorageUploadDebugAdminRoute,
  ],
});
