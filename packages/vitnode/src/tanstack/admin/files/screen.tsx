import { useSuspenseQuery } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { FilesWorkspace } from "@/components/media/finder";
import { DataTableNavigationProvider } from "@/components/table/navigation";
import { PageTitle } from "@/components/ui/page-title";
import { FilesTableContent } from "@/views/admin/views/core/system/files/files-table-content";

import type { AdminTableNavigate } from "../table-search";
import type { AdminFilesRouteData } from "./route";
import type {
  AdminFilesRouteSearch,
  UncheckedAdminFilesSearch,
} from "./route-search";

import { RouteMessages } from "../../i18n/route-messages";
import { useAdminPermission } from "../permissions";
import { useTableNavigation } from "../table-navigation";
import { adminFilesQuery, useAdminFilesDeleteCallbacks } from "./query";
import { ADMIN_FILES_NAMESPACES } from "./route";
import { FILES_MODULE } from "./route";
import { adminFilesSearchFrom, adminFilesSearchParams } from "./route-search";

export interface AdminFilesRouteProps extends AdminFilesRouteData {
  navigate: AdminTableNavigate<AdminFilesRouteSearch>;
  search: UncheckedAdminFilesSearch;
}

export const AdminFilesRouteContent = ({
  description,
  navigate,
  params,
  search,
  title,
}: AdminFilesRouteProps) => {
  const { data } = useSuspenseQuery(adminFilesQuery({ params }));
  const { onDeleteFile, onDeleteFiles } = useAdminFilesDeleteCallbacks();
  const canDelete = useAdminPermission({
    module: FILES_MODULE,
    permission: "can_delete",
    plugin: manifest.id,
  });
  const canDownload = useAdminPermission({
    module: FILES_MODULE,
    permission: "can_download",
    plugin: manifest.id,
  });

  const navigation = useTableNavigation(
    search,
    navigate,
    adminFilesSearchParams,
    adminFilesSearchFrom,
  );

  return (
    <RouteMessages namespaces={ADMIN_FILES_NAMESPACES}>
      <div className="p-6">
        <PageTitle desc={description} h1={title} />

        <FilesWorkspace admin={true}>
          <DataTableNavigationProvider value={navigation}>
            <FilesTableContent
              canDelete={canDelete}
              canDownload={canDownload}
              data={data}
              onDeleteFile={onDeleteFile}
              onDeleteFiles={onDeleteFiles}
            />
          </DataTableNavigationProvider>
        </FilesWorkspace>
      </div>
    </RouteMessages>
  );
};
