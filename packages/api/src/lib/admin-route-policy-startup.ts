import type { OpenAPIHono } from "@hono/zod-openapi";

import type { PermissionStaffModulesInput } from "./permission-staff";

import {
  AdminRoutePolicyError,
  validateAdminRoutePolicies,
} from "./admin-route-policy";
import { normalizePermissionStaffModules } from "./permission-staff";

interface MountablePlugin {
  hono: Pick<OpenAPIHono, "routes">;
  permissionStaff?: {
    admin?: PermissionStaffModulesInput;
    moderator?: PermissionStaffModulesInput;
  };
  pluginId: string;
}

/**
 * The startup check `VitNodeAPI` runs over the installed plugins: every
 * AdminCP route declares one valid policy, and every permission it names is
 * declared by an installed plugin. One pass, before the app serves anything;
 * nothing is checked per request.
 *
 * @throws {AdminRoutePolicyError} Listing each route and how to fix it.
 */
export const assertAdminRoutePolicies = (
  plugins: readonly MountablePlugin[],
): void => {
  const catalog = plugins.map(plugin => ({
    admin: normalizePermissionStaffModules(plugin.permissionStaff?.admin),
    moderator: normalizePermissionStaffModules(
      plugin.permissionStaff?.moderator,
    ),
    pluginId: plugin.pluginId,
  }));
  const routes = plugins.flatMap(plugin =>
    plugin.hono.routes.map(route => ({
      handler: route.handler,
      method: route.method,
      path: `/${plugin.pluginId}${route.path}`,
    })),
  );
  const { issues } = validateAdminRoutePolicies(routes, { catalog });
  if (issues.length > 0) throw new AdminRoutePolicyError(issues);
};
