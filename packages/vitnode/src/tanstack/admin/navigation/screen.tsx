import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { NavigationForm } from "@/views/admin/views/core/system/navigation/navigation-form";
import { adminSiteNavigationQueryOptions } from "@/views/admin/views/core/system/navigation/navigation-query";

import type { AdminNavigationRouteData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import { ADMIN_NAVIGATION_NAMESPACES } from "./route";

/** AdminCP → System → Navigation: the public header menu and mobile bottom bar. */
export const AdminNavigationRouteContent = ({
  description,
  title,
}: AdminNavigationRouteData) => {
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(adminSiteNavigationQueryOptions());

  return (
    <RouteMessages namespaces={ADMIN_NAVIGATION_NAMESPACES}>
      <div className="flex flex-col gap-6 px-4 pt-6 sm:px-6">
        <NavigationForm
          data={data}
          description={description}
          onReload={async () => {
            await queryClient.invalidateQueries({
              queryKey: adminSiteNavigationQueryOptions().queryKey,
            });

            return queryClient.getQueryData(
              adminSiteNavigationQueryOptions().queryKey,
            );
          }}
          title={title}
        />
      </div>
    </RouteMessages>
  );
};
