import { buildModule } from "@/builders";

import { contentTrashImpactAdminRoute } from "./routes/impact.route";
import { listContentTrashAdminRoute } from "./routes/list.route";
import { purgeContentTrashAdminRoute } from "./routes/purge.route";
import { restoreContentTrashAdminRoute } from "./routes/restore.route";
import { contentTrashTypesAdminRoute } from "./routes/types.route";

/** AdminCP → Content → Recycle Bin: `/api/@vitnode/core/admin/content-trash`. */
export const contentTrashAdminModule = buildModule({
  name: "content-trash",
  // The fixed paths come before `/{id}/impact`.
  routes: [
    listContentTrashAdminRoute,
    contentTrashTypesAdminRoute,
    restoreContentTrashAdminRoute,
    purgeContentTrashAdminRoute,
    contentTrashImpactAdminRoute,
  ],
});
