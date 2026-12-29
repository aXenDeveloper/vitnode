import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import React from "react";

import type { TagSheetState } from "@/views/admin/views/core/content/tags/tags-content";

import {
  AdminStaffPermissionGate,
  useAdminStaffPermission,
} from "@/components/staff-permission/provider";
import { DataTableNavigationProvider } from "@/components/table/navigation";
import { PageTitle } from "@/components/ui/page-title";
import { TablePendingSkeleton } from "@/tanstack/pending";
import {
  adminTagsQueryOptions,
  adminTagsQueryRoot,
} from "@/views/admin/views/core/content/tags/tags-api";
import {
  CreateTagButton,
  PendingTagsAlert,
  TagsContent,
} from "@/views/admin/views/core/content/tags/tags-content";
import { ADMIN_TAG_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import type { AdminTableNavigate } from "../table-search";
import type { AdminTagsRouteData } from "./route";
import type { TagsRouteSearch } from "./route-search";

import { RouteMessages } from "../../i18n/route-messages";
import { useAdminIdentity } from "../identity";
import { useTableNavigation } from "../table-navigation";
import { ADMIN_TAGS_NAMESPACES } from "./route";
import { tagsQueryOf, tagsSearchFrom, tagsSearchParams } from "./route-search";

export interface AdminTagsRouteProps extends AdminTagsRouteData {
  navigate: AdminTableNavigate<TagsRouteSearch>;
  search: TagsRouteSearch;
}

const TagsScreen = ({
  description,
  navigate,
  search,
  title,
}: AdminTagsRouteProps) => {
  const adminUserId = useAdminIdentity();
  const queryClient = useQueryClient();
  const query = tagsQueryOf(search);
  const { data } = useQuery({
    ...adminTagsQueryOptions(adminUserId, query),
    placeholderData: keepPreviousData,
  });
  const canArchive = useAdminStaffPermission(ADMIN_TAG_PERMISSIONS.archive);
  const canCreate = useAdminStaffPermission(ADMIN_TAG_PERMISSIONS.create);
  const canEdit = useAdminStaffPermission(ADMIN_TAG_PERMISSIONS.edit);
  const canMerge = useAdminStaffPermission(ADMIN_TAG_PERMISSIONS.merge);
  const [sheet, setSheet] = React.useState<TagSheetState>({ mode: "create" });
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const openSheet = (state: TagSheetState) => {
    setSheet(state);
    setSheetOpen(true);
  };
  const navigation = useTableNavigation(
    search,
    navigate,
    tagsSearchParams,
    tagsSearchFrom,
  );
  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: adminTagsQueryRoot(adminUserId),
    });
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageTitle className="mb-0" desc={description} h1={title}>
        <AdminStaffPermissionGate {...ADMIN_TAG_PERMISSIONS.create}>
          <CreateTagButton onCreate={() => openSheet({ mode: "create" })} />
        </AdminStaffPermissionGate>
      </PageTitle>

      {data && data.pending > 0 && query.status !== "pending" ? (
        <PendingTagsAlert
          count={data.pending}
          onReview={() =>
            void navigate({
              resetScroll: false,
              search: { status: "pending" },
            })
          }
        />
      ) : null}

      <DataTableNavigationProvider value={navigation}>
        {data ? (
          <TagsContent
            adminUserId={adminUserId}
            data={data}
            onOpenSheet={openSheet}
            onRefresh={refresh}
            onSheetOpenChange={setSheetOpen}
            permissions={{ canArchive, canCreate, canEdit, canMerge }}
            sheet={sheet}
            sheetOpen={sheetOpen}
            status={query.status}
          />
        ) : (
          <TablePendingSkeleton />
        )}
      </DataTableNavigationProvider>
    </div>
  );
};

export const AdminTagsRouteContent = (props: AdminTagsRouteProps) => (
  <RouteMessages namespaces={ADMIN_TAGS_NAMESPACES}>
    <TagsScreen {...props} />
  </RouteMessages>
);
