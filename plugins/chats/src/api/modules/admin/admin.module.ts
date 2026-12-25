import { buildModule } from "@/api/builders";

import {
  createRestrictionAdminRoute,
  deleteRestrictionAdminRoute,
  listRestrictionsAdminRoute,
} from "./routes/restrictions.route";
import {
  readSettingsAdminRoute,
  saveSettingsAdminRoute,
} from "./routes/settings.route";

export const adminModule = buildModule({
  name: "admin",
  routes: [
    readSettingsAdminRoute,
    saveSettingsAdminRoute,
    listRestrictionsAdminRoute,
    createRestrictionAdminRoute,
    deleteRestrictionAdminRoute,
  ],
});
