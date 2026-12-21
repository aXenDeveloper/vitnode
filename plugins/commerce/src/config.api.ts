import {
  type ApiPluginContract,
  buildApiPlugin,
} from "@vitnode/api/lib/plugin";

import { buildModule } from "./api/builders";
import { changeEvent } from "./api/common";
import { settingsRoutes } from "./api/settings";
import { manifest } from "./manifest.gen";
import { staffPermissions } from "./staff-permissions";
/** Register Commerce in the API host. Sales stay off until configured by staff. */
export const commerceApiPlugin = () =>
  buildApiPlugin({
    manifest,
    permissionStaff: staffPermissions,
    eventDefinitions: [changeEvent],
    modules: [buildModule({ name: "admin", routes: [...settingsRoutes] })],
  });
export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof commerceApiPlugin>
>;
