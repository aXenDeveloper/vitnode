import { buildModule } from "@/builders";

import { bulkDeleteWordFiltersAdminRoute } from "./routes/bulk-delete.route";
import { bulkUpdateWordFiltersAdminRoute } from "./routes/bulk-update.route";
import { createWordFilterAdminRoute } from "./routes/create.route";
import { deleteWordFilterAdminRoute } from "./routes/delete.route";
import { importWordFiltersAdminRoute } from "./routes/import.route";
import { listWordFiltersAdminRoute } from "./routes/list.route";
import { updateWordFilterAdminRoute } from "./routes/update.route";

export const wordFiltersAdminModule = buildModule({
  name: "word-filters",
  // The fixed paths come before `/{id}`, so `PATCH /bulk` never reads as an id.
  routes: [
    listWordFiltersAdminRoute,
    createWordFilterAdminRoute,
    importWordFiltersAdminRoute,
    bulkUpdateWordFiltersAdminRoute,
    bulkDeleteWordFiltersAdminRoute,
    updateWordFilterAdminRoute,
    deleteWordFilterAdminRoute,
  ],
});
