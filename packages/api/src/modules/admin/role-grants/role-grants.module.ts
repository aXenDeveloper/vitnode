import { buildModule } from "@/builders";

import {
  endRoleGrantAdminRoute,
  extendRoleGrantAdminRoute,
} from "./routes/actions.route";
import { createRoleGrantAdminRoute } from "./routes/create.route";
import { listRoleGrantsAdminRoute } from "./routes/list.route";
import { userRoleGrantsAdminRoute } from "./routes/user.route";

/** The AdminCP "Temporary roles" tab. */
export const roleGrantsAdminModule = buildModule({
  name: "role-grants",
  routes: [
    listRoleGrantsAdminRoute,
    userRoleGrantsAdminRoute,
    createRoleGrantAdminRoute,
    extendRoleGrantAdminRoute,
    endRoleGrantAdminRoute,
  ],
});
