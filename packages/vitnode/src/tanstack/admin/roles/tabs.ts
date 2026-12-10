import type { PermissionsStaffArgs } from "@vitnode/api/lib/permission-staff";

import { ADMIN_ROLE_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

export const ROLES_PATH = "/admin/core/users/roles";

export const ROLES_TABS = [
  "roles",
  "promotions",
  "temporary",
  "store",
] as const;
export type RolesTab = (typeof ROLES_TABS)[number];

export const ROLES_TAB_PATHS: Record<RolesTab, string> = {
  promotions: `${ROLES_PATH}/promotions`,
  roles: ROLES_PATH,
  store: `${ROLES_PATH}/store`,
  temporary: `${ROLES_PATH}/temporary`,
};

/** The permission each tab needs; the layout hides the tabs an admin lacks. */
export const ROLES_TAB_PERMISSION: Record<RolesTab, PermissionsStaffArgs> = {
  promotions: ADMIN_ROLE_PERMISSIONS.promotions,
  roles: ADMIN_ROLE_PERMISSIONS.view,
  store: ADMIN_ROLE_PERMISSIONS.store,
  temporary: ADMIN_ROLE_PERMISSIONS.temporary,
};

export const rolesTabFromPath = (pathname: string): RolesTab => {
  const segment = pathname
    .replace(/\/+$/, "")
    .slice(ROLES_PATH.length)
    .split("/")[1];

  return ROLES_TABS.find(tab => tab !== "roles" && tab === segment) ?? "roles";
};

/**
 * The tabs an admin sees: those their permissions allow, and the Store tab
 * only while a payment provider is configured.
 */
export const visibleRolesTabs = ({
  can,
  storeEnabled,
}: {
  can: (args: PermissionsStaffArgs) => boolean;
  storeEnabled: boolean;
}): RolesTab[] =>
  ROLES_TABS.filter(
    tab => can(ROLES_TAB_PERMISSION[tab]) && (tab !== "store" || storeEnabled),
  );
