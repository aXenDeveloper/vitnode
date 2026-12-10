import type { PermissionsStaffArgs } from "@vitnode/api/lib/permission-staff";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { hasStaffPermission } from "@vitnode/api/lib/staff-permission";
import { useTranslations } from "use-intl";

import { PageTitle } from "@/components/ui/page-title";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { adminRoleStoreStatusQuery } from "@/views/admin/views/core/users/role-store/role-store-status";

import type { AdminRolesLayoutData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import { useAdminPermissions } from "../permissions";
import { ADMIN_ROLES_NAMESPACES } from "./route";
import { ROLES_TAB_PATHS, rolesTabFromPath, visibleRolesTabs } from "./tabs";

const RolesLayout = ({
  adminUserId,
  children,
  description,
  title,
}: AdminRolesLayoutData & { children: React.ReactNode }) => {
  const t = useTranslations("admin.role_automation.tabs");
  const permissions = useAdminPermissions();
  const { data: store } = useSuspenseQuery(
    adminRoleStoreStatusQuery(adminUserId),
  );
  const tabs = visibleRolesTabs({
    can: (args: PermissionsStaffArgs) => hasStaffPermission(permissions, args),
    storeEnabled: store.enabled,
  });
  const tab = useRouterState({
    select: state => rolesTabFromPath(state.location.pathname),
  });

  return (
    <div className="flex flex-col">
      <header className="flex flex-col gap-4 border-b px-4 pt-4 sm:px-6 sm:pt-6">
        <PageTitle className="mb-0" desc={description} h1={title} />
        {tabs.length > 1 ? (
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <Tabs className="min-w-max" value={tab}>
              <TabsList className="h-11" variant="line">
                {tabs.map(item => (
                  <TabsTrigger
                    className="px-3"
                    key={item}
                    nativeButton={false}
                    render={<Link to={ROLES_TAB_PATHS[item]} />}
                    value={item}
                  >
                    {t(item)}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
        ) : null}
      </header>

      <div className="min-w-0 p-4 sm:p-6">{children}</div>
    </div>
  );
};

/** The Roles page frame: title and the tabs this admin may open. */
export const AdminRolesLayoutContent = (
  props: AdminRolesLayoutData & { children: React.ReactNode },
) => (
  <RouteMessages namespaces={ADMIN_ROLES_NAMESPACES}>
    <RolesLayout {...props} />
  </RouteMessages>
);
