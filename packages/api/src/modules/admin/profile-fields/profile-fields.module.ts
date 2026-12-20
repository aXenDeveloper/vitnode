import { buildModule } from "@/builders";

import {
  createProfileFieldCategoryRoute,
  deleteProfileFieldCategoryRoute,
  reorderProfileFieldCategoriesRoute,
  updateProfileFieldCategoryRoute,
} from "./routes/categories.route";
import { createProfileFieldAdminRoute } from "./routes/create.route";
import { deleteProfileFieldAdminRoute } from "./routes/delete.route";
import { profileFieldImpactAdminRoute } from "./routes/impact.route";
import { listProfileFieldsAdminRoute } from "./routes/list.route";
import { reorderProfileFieldsAdminRoute } from "./routes/reorder.route";
import {
  archiveProfileFieldAdminRoute,
  restoreProfileFieldAdminRoute,
} from "./routes/status.route";
import {
  moveProfileNameRoute,
  updateProfileFieldAdminRoute,
} from "./routes/update.route";

export const profileFieldsAdminModule = buildModule({
  name: "profile-fields",
  routes: [
    listProfileFieldsAdminRoute,
    createProfileFieldCategoryRoute,
    updateProfileFieldCategoryRoute,
    reorderProfileFieldCategoriesRoute,
    deleteProfileFieldCategoryRoute,
    createProfileFieldAdminRoute,
    reorderProfileFieldsAdminRoute,
    profileFieldImpactAdminRoute,
    archiveProfileFieldAdminRoute,
    restoreProfileFieldAdminRoute,
    moveProfileNameRoute,
    updateProfileFieldAdminRoute,
    deleteProfileFieldAdminRoute,
  ],
});
