import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { GeneralSettingsForm } from "@/views/admin/views/core/system/general/general-form";
import { adminSiteSettingsQueryOptions } from "@/views/admin/views/core/system/general/general-query";

import type { AdminGeneralRouteData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import { ADMIN_GENERAL_NAMESPACES } from "./route";

/** AdminCP → System → General: identity, branding, sharing and app settings. */
export const AdminGeneralRouteContent = ({
  description,
  title,
}: AdminGeneralRouteData) => {
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(adminSiteSettingsQueryOptions());

  return (
    <RouteMessages namespaces={ADMIN_GENERAL_NAMESPACES}>
      <div className="flex flex-col gap-6 px-4 pt-6 sm:px-6">
        <GeneralSettingsForm
          data={data}
          description={description}
          onReload={async () => {
            const { queryKey } = adminSiteSettingsQueryOptions();
            await queryClient.invalidateQueries({ queryKey });
            const state = queryClient.getQueryState(queryKey);

            // Still invalidated: the refetch failed and `data` is the old copy.
            return state?.isInvalidated ? undefined : state?.data;
          }}
          title={title}
        />
      </div>
    </RouteMessages>
  );
};
