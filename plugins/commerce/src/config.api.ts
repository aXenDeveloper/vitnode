import {
  type ApiPluginContract,
  buildApiPlugin,
} from "@vitnode/api/lib/plugin";

import type { Handler } from "./api/registry";

import { buildModule } from "./api/builders";
import { catalogRoutes } from "./api/catalog";
import { changeEvent } from "./api/common";
import { fulfillment } from "./api/fulfillment";
import { orderRoutes } from "./api/orders";
import { checkoutRoute, paymentTask } from "./api/payment";
import { refundModule } from "./api/refunds";
import { isForSale, roleHandler, roleSettings } from "./api/roles";
import { settingsRoutes } from "./api/settings";
import { manifest } from "./manifest.gen";
import { staffPermissions } from "./staff-permissions";
/** Register Commerce in the API host. Sales stay off until configured by staff. */
export const commerceApiPlugin = (handlers: Handler[] = []) => {
  const engine = fulfillment([roleHandler, ...handlers]);
  const refund = refundModule(engine.entries);
  return buildApiPlugin({
    manifest,
    permissionStaff: staffPermissions,
    roleSettings,
    eventDefinitions: [changeEvent],
    modules: [
      buildModule({
        name: "shop",
        queueTasks: [refund.task, paymentTask(engine.enqueue), engine.task],
        cronJobs: [refund.cron, engine.repair],
        routes: [
          checkoutRoute(engine.allowed),
          ...orderRoutes(engine.allowed, engine.plan, engine.enqueue),
        ],
      }),
      buildModule({
        name: "admin",
        routes: [
          refund.route,
          ...settingsRoutes,
          ...engine.routes,
          ...catalogRoutes(async (db, source) =>
            source.startsWith("core:role:")
              ? await isForSale(db, source)
              : engine.plan(source).length > 0,
          ),
        ],
      }),
    ],
  });
};
export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof commerceApiPlugin>
>;
