import { buildModule } from "@/builders";

import { bulkMailAudienceCountAdminRoute } from "./routes/audience-count.route";
import {
  cancelBulkMailAdminRoute,
  pauseBulkMailAdminRoute,
  resumeBulkMailAdminRoute,
} from "./routes/control.routes";
import { createBulkMailAdminRoute } from "./routes/create.route";
import { deleteBulkMailAdminRoute } from "./routes/delete.route";
import { bulkMailFailuresAdminRoute } from "./routes/failures.route";
import { listBulkMailsAdminRoute } from "./routes/list.route";
import { previewBulkMailAdminRoute } from "./routes/preview.route";
import { sendBulkMailAdminRoute } from "./routes/send.route";
import { showBulkMailAdminRoute } from "./routes/show.route";
import { testBulkMailAdminRoute } from "./routes/test.route";
import { updateBulkMailAdminRoute } from "./routes/update.route";

export const bulkMailAdminModule = buildModule({
  name: "bulk-mail",
  routes: [
    listBulkMailsAdminRoute,
    createBulkMailAdminRoute,
    bulkMailAudienceCountAdminRoute,
    previewBulkMailAdminRoute,
    showBulkMailAdminRoute,
    updateBulkMailAdminRoute,
    deleteBulkMailAdminRoute,
    testBulkMailAdminRoute,
    sendBulkMailAdminRoute,
    pauseBulkMailAdminRoute,
    resumeBulkMailAdminRoute,
    cancelBulkMailAdminRoute,
    bulkMailFailuresAdminRoute,
  ],
});
