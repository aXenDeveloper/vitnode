import {
  type ApiPluginContract,
  buildApiPlugin,
} from "@vitnode/api/lib/plugin";

import type { Marketplace } from "./api/orders";
import type { Handler } from "./api/registry";

import { buildModule } from "./api/builders";
import { catalogRoutes } from "./api/catalog";
import { changeEvent } from "./api/common";
import { fulfillment } from "./api/fulfillment";
import { notice } from "./api/notices";
import { orderRoutes } from "./api/orders";
import { checkoutRoute, paymentTask } from "./api/payment";
import { refundModule } from "./api/refunds";
import { roleHandler, roleSettings } from "./api/roles";
import { settingsRoutes } from "./api/settings";
import { storefrontRoute } from "./api/storefront";
import messages from "./locales";
import { manifest } from "./manifest.gen";
import { staffPermissions } from "./staff-permissions";
/** Register Commerce in the API host. Sales stay off until configured by staff. */
export const commerceApiPlugin = (
  handlers: Handler[] = [],
  marketplace?: Marketplace,
) => {
  const engine = fulfillment([roleHandler, ...handlers]);
  const refund = refundModule(engine.entries);
  return buildApiPlugin({
    manifest,
    permissionStaff: staffPermissions,
    roleSettings,
    notificationTypes: [notice],
    messages,
    eventDefinitions: [changeEvent],
    modules: [
      buildModule({
        name: "shop",
        queueTasks: [refund.task, paymentTask(engine.enqueue), engine.task],
        cronJobs: [refund.cron, engine.repair],
        routes: [
          storefrontRoute(handlers),
          refund.memberRoute,
          checkoutRoute(engine.allowed, marketplace?.destination),
          ...orderRoutes(
            engine.allowed,
            engine.plan,
            engine.enqueue,
            engine.entries,
            marketplace,
          ),
        ],
      }),
      buildModule({
        name: "admin",
        routes: [
          refund.route,
          ...settingsRoutes,
          ...engine.routes,
          ...catalogRoutes(engine.available),
        ],
      }),
    ],
  });
};
export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof commerceApiPlugin>
>;
