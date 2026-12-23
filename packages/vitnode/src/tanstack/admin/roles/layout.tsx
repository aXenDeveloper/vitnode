import type { PermissionsStaffArgs } from "@vitnode/api/lib/permission-staff";

import { Link, useRouterState } from "@tanstack/react-router";
import { hasStaffPermission } from "@vitnode/api/lib/staff-permission";
import { useTranslations } from "use-intl";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { RouteMessages } from "../../i18n/route-messages";
import { PageRegion } from "../../view-transitions/region";
import { useAdminPermissions } from "../permissions";
import { ADMIN_ROLES_NAMESPACES } from "./route";
import { ROLES_TAB_PATHS, rolesTabFromPath, visibleRolesTabs } from "./tabs";

const RolesLayout = ({ children }: { children: React.ReactNode }) => {
  const t = useTranslations("admin.role_automation.tabs");
  const permissions = useAdminPermissions();
  const tabs = visibleRolesTabs((args: PermissionsStaffArgs) =>
    hasStaffPermission(permissions, args),
  );
  const tab = useRouterState({
    select: state => rolesTabFromPath(state.location.pathname),
  });

  return (
    <div className="flex flex-col">
      {tabs.length > 1 ? (
        <div className="border-b">
          {/* The underline hangs below the list: the bottom padding keeps it
              inside the scroll area, the negative margin sets it on the border. */}
          <div className="-mb-px overflow-x-auto pt-1 pb-0.5 sm:px-2">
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
        </div>
      ) : null}

      <PageRegion className="min-w-0 p-4 sm:p-6">{children}</PageRegion>
    </div>
  );
};

/** The Roles page frame: the tabs this admin may open, above the tab itself. */
export const AdminRolesLayoutContent = ({
  children,
}: {
  children: React.ReactNode;
}) => (
  <RouteMessages namespaces={ADMIN_ROLES_NAMESPACES}>
    <RolesLayout>{children}</RolesLayout>
  </RouteMessages>
);
