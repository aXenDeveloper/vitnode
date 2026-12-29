import {
  type ApiPluginContract,
  buildApiPlugin,
} from "@vitnode/api/lib/plugin";

import { adminRoutes } from "./api/admin";
import { buildModule } from "./api/builders";
import { catalogRoutes } from "./api/catalog";
import { changeEvent, type CommerceOffers } from "./api/common";
import messages from "./locales";
import { manifest } from "./manifest.gen";
import { staffPermissions } from "./staff-permissions";

/**
 * Install the catalog, private delivery routes and staff license manager.
 * Pass a live offer lookup to show purchases when Commerce is installed.
 * @example
 * ```ts
 * const plugin = downloadsApiPlugin();
 * ```
 */
export const downloadsApiPlugin = ({
  commerce,
}: { commerce?: CommerceOffers } = {}) =>
  buildApiPlugin({
    manifest,
    messages,
    permissionStaff: staffPermissions,
    eventDefinitions: [changeEvent],
    modules: [
      buildModule({ name: "admin", routes: [...adminRoutes(commerce)] }),
      buildModule({ name: "catalog", routes: [...catalogRoutes(commerce)] }),
    ],
  });

/** The generated route registry imports this contract to type the fetcher. */
export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof downloadsApiPlugin>
>;
