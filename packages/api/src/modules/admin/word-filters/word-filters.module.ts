import { buildModule } from "@/builders";

import { createWordFilterAdminRoute } from "./routes/create.route";
import { deleteWordFilterAdminRoute } from "./routes/delete.route";
import { listWordFiltersAdminRoute } from "./routes/list.route";
import { updateWordFilterAdminRoute } from "./routes/update.route";

export const wordFiltersAdminModule = buildModule({
  name: "word-filters",
  routes: [
    listWordFiltersAdminRoute,
    createWordFilterAdminRoute,
    updateWordFilterAdminRoute,
    deleteWordFilterAdminRoute,
  ],
});
