import { buildModule } from "@/builders";

import {
  createRolePackageAdminRoute,
  deleteRolePackageAdminRoute,
  listRolePackagesAdminRoute,
  updateRolePackageAdminRoute,
} from "./routes/packages.route";
import { listRolePurchasesAdminRoute } from "./routes/purchases.route";
import { roleStoreStatusAdminRoute } from "./routes/status.route";

/** The AdminCP "Store" tab, shown only while a payment provider is configured. */
export const roleStoreAdminModule = buildModule({
  name: "role-store",
  routes: [
    roleStoreStatusAdminRoute,
    listRolePackagesAdminRoute,
    createRolePackageAdminRoute,
    updateRolePackageAdminRoute,
    deleteRolePackageAdminRoute,
    listRolePurchasesAdminRoute,
  ],
});
