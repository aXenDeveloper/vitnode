import type { PermissionsStaffArgs } from "@vitnode/api/lib/permission-staff";

import { useRouterState } from "@tanstack/react-router";
import { hasStaffPermission } from "@vitnode/api/lib/staff-permission";

import { PageTitle } from "@/components/ui/page-title";
import { debugHealth } from "@/views/admin/views/core/debug/health/health";
import { DebugNav } from "@/views/admin/views/core/debug/nav/debug-nav";

import type { AdminDebugLayoutData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import { PageRegion } from "../../view-transitions/region";
import { useAdminPermissions } from "../permissions";
import { useDebugSources } from "./query";
import { ADMIN_DEBUG_NAMESPACES } from "./route";
import { debugTabFromPath } from "./route-search";
import { visibleDebugTabs } from "./tabs";

export const AdminDebugLayoutContent = ({
  children,
  description,
  title,
}: Pick<AdminDebugLayoutData, "description" | "title"> & {
  children: React.ReactNode;
}) => {
  const permissions = useAdminPermissions();
  const tabs = visibleDebugTabs((args: PermissionsStaffArgs) =>
    hasStaffPermission(permissions, args),
  );
  const tab = useRouterState({
    select: state => debugTabFromPath(state.location.pathname),
  });
  const health = debugHealth(useDebugSources());

  return (
    <RouteMessages namespaces={ADMIN_DEBUG_NAMESPACES}>
      <div className="@container/debug flex flex-col gap-6 p-4 sm:p-6">
        <PageTitle className="mb-0" desc={description} h1={title} />

        <div className="grid gap-4 @2xl/debug:grid-cols-[14rem_minmax(0,1fr)] @4xl/debug:grid-cols-[16rem_minmax(0,1fr)] @4xl/debug:gap-6">
          <DebugNav active={tab} health={health} tabs={tabs} />
          <PageRegion className="@container/debug-panel min-w-0">
            {children}
          </PageRegion>
        </div>
      </div>
    </RouteMessages>
  );
};
