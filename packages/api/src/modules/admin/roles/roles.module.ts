import { buildModule } from "@/builders";

import { createRoleAdminRoute } from "./routes/create.route";
import { deleteRoleAdminRoute } from "./routes/delete.route";
import { roleDeletionImpactAdminRoute } from "./routes/deletion-impact.route";
import { listRolesAdminRoute } from "./routes/list.route";
import {
  applyRoleSanctionAdminRoute,
  listRoleSanctionsAdminRoute,
  revokeRoleSanctionAdminRoute,
} from "./routes/sanctions.route";
import {
  showRoleSettingsAdminRoute,
  updateRoleSettingsAdminRoute,
} from "./routes/settings.route";
import { showRoleAdminRoute } from "./routes/show.route";
import { updateRoleAdminRoute } from "./routes/update.route";

export const rolesAdminModule = buildModule({
  name: "roles",
  routes: [
    listRolesAdminRoute,
    showRoleAdminRoute,
    createRoleAdminRoute,
    updateRoleAdminRoute,
    deleteRoleAdminRoute,
    roleDeletionImpactAdminRoute,
    listRoleSanctionsAdminRoute,
    applyRoleSanctionAdminRoute,
    revokeRoleSanctionAdminRoute,
    showRoleSettingsAdminRoute,
    updateRoleSettingsAdminRoute,
  ],
});
