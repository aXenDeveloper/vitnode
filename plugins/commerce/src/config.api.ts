import {
  type ApiPluginContract,
  buildApiPlugin,
} from "@vitnode/api/lib/plugin";

import { buildModule } from "./api/builders";
import { catalogRoutes } from "./api/catalog";
import { changeEvent } from "./api/common";
import { orderRoutes } from "./api/orders";
import { checkoutRoute, paymentTask } from "./api/payment";
import { settingsRoutes } from "./api/settings";
import { manifest } from "./manifest.gen";
import { staffPermissions } from "./staff-permissions";
/** Register Commerce in the API host. Sales stay off until configured by staff. */
export const commerceApiPlugin = () =>
  buildApiPlugin({
    manifest,
    permissionStaff: staffPermissions,
    eventDefinitions: [changeEvent],
    modules: [
      buildModule({
        name: "shop",
        queueTasks: [paymentTask],
        routes: [
          checkoutRoute(async () => await Promise.resolve(false)),
          ...orderRoutes(async () => await Promise.resolve(false)),
        ],
      }),
      buildModule({
        name: "admin",
        routes: [...settingsRoutes, ...catalogRoutes(() => false)],
      }),
    ],
  });
export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof commerceApiPlugin>
>;
