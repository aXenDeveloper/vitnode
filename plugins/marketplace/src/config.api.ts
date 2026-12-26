import {
  type ApiPluginContract,
  buildApiPlugin,
} from "@vitnode/api/lib/plugin";

import { buildModule } from "./api/builders";
import { changeEvent } from "./api/common";
import { marketplacePersonalData } from "./api/personal-data";
import { connectRoutes } from "./api/connect";
import { adminFinanceRoutes, financeRoutes } from "./api/finance";
import {
  type PublicationOptions,
  productRoutes,
  reviewRoutes,
} from "./api/products";
import { sellerRoutes, verificationRoutes } from "./api/sellers";
import messages from "./locales";
import { manifest } from "./manifest.gen";
import { staffPermissions } from "./staff-permissions";

/**
 * Install the seller directory, publisher dashboard and review queues.
 * Only approved listings can create Commerce offers. Register the matching
 * fulfillment handler with Commerce and validate ownership in allowSource.
 * @example
 * marketplaceApiPlugin({ downloads: marketplaceDownloads })
 */
export const marketplaceApiPlugin = (options: PublicationOptions = {}) =>
  buildApiPlugin({
    manifest,
    messages,
    personalData: marketplacePersonalData,
    permissionStaff: staffPermissions,
    eventDefinitions: [changeEvent],
    modules: [
      buildModule({
        name: "market",
        routes: [
          ...sellerRoutes(!!options.downloads),
          ...productRoutes(options),
          ...financeRoutes,
          ...connectRoutes,
        ],
      }),
      buildModule({
        name: "admin",
        routes: [
          ...verificationRoutes(!!options.downloads),
          ...reviewRoutes(options),
          ...adminFinanceRoutes,
        ],
      }),
    ],
  });

/** Generated route registry type for the host and the browser fetcher. */
export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof marketplaceApiPlugin>
>;
