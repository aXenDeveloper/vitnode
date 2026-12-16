import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import React from "react";

import type { DataTableNavigation } from "@/components/table/navigation";
import type {
  WordFilterActions,
  WordFilterSheetState,
} from "@/views/admin/views/core/moderation/word-filter/word-filter-content";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import {
  AdminStaffPermissionGate,
  useAdminStaffPermission,
} from "@/components/staff-permission/provider";
import { DataTableNavigationProvider } from "@/components/table/navigation";
import { PageTitle } from "@/components/ui/page-title";
import {
  adminWordFiltersQueryOptions,
  adminWordFiltersQueryRoot,
  bulkDeleteAdminWordFilters,
  bulkUpdateAdminWordFilters,
  importAdminWordFilters,
  saveAdminWordFilter,
} from "@/views/admin/views/core/moderation/word-filter/word-filter-api";
import {
  CreateWordFilterButton,
  WordFilterContent,
  WordFilterIoMenu,
} from "@/views/admin/views/core/moderation/word-filter/word-filter-content";
import { WordFilterTestButton } from "@/views/admin/views/core/moderation/word-filter/word-filter-test";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import { ADMIN_WORD_FILTER_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import type { AdminTableNavigate } from "../table-search";
import type { AdminWordFilterRouteData } from "./route";
import type { WordFilterRouteSearch } from "./route-search";

import { RouteMessages } from "../../i18n/route-messages";
import { useAdminIdentity } from "../identity";
import { ADMIN_WORD_FILTER_NAMESPACES } from "./route";
import {
  visibleWordFilters,
  wordFilterSearchFrom,
  wordFilterSearchParams,
} from "./route-search";

export interface AdminWordFilterRouteProps extends AdminWordFilterRouteData {
  navigate: AdminTableNavigate<WordFilterRouteSearch>;
  search: WordFilterRouteSearch;
}

const WordFilterScreen = ({
  description,
  navigate,
  search,
  title,
}: AdminWordFilterRouteProps) => {
  const adminUserId = useAdminIdentity();
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(adminWordFiltersQueryOptions(adminUserId));
  const canManage = useAdminStaffPermission(
    ADMIN_WORD_FILTER_PERMISSIONS.manage,
  );
  const [sheet, setSheet] = React.useState<WordFilterSheetState>({
    mode: "create",
  });
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const openSheet = (state: WordFilterSheetState) => {
    setSheet(state);
    setSheetOpen(true);
  };

  const navigation = React.useMemo<DataTableNavigation>(
    () => ({
      navigate: async nextSearch => {
        await navigate({
          resetScroll: false,
          search: wordFilterSearchFrom(nextSearch),
        });
      },
      searchParams: wordFilterSearchParams(search),
    }),
    [navigate, search],
  );
  const rows = React.useMemo(
    () => visibleWordFilters(data, navigation.searchParams),
    [data, navigation.searchParams],
  );

  const refreshing =
    <TArgs extends unknown[], TData>(
      write: (...args: TArgs) => Promise<AdminMutationResult<TData>>,
    ) =>
    async (...args: TArgs) => {
      const result = await write(...args);
      if (!isAdminMutationError(result)) {
        await queryClient.invalidateQueries({
          queryKey: adminWordFiltersQueryRoot(adminUserId),
        });
      }

      return result;
    };
  const actions: WordFilterActions = {
    bulkDelete: refreshing(bulkDeleteAdminWordFilters),
    bulkUpdate: refreshing(bulkUpdateAdminWordFilters),
    importFilters: refreshing(importAdminWordFilters),
    save: refreshing(saveAdminWordFilter),
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageTitle className="mb-0" desc={description} h1={title}>
        <WordFilterTestButton filters={data} />
        <WordFilterIoMenu
          canManage={canManage}
          onImport={() => {
            setImportOpen(true);
          }}
          shown={rows}
          total={data.length}
        />
        <AdminStaffPermissionGate {...ADMIN_WORD_FILTER_PERMISSIONS.manage}>
          <CreateWordFilterButton
            count={data.length}
            onCreate={() => {
              openSheet({ mode: "create" });
            }}
          />
        </AdminStaffPermissionGate>
      </PageTitle>

      <DataTableNavigationProvider value={navigation}>
        <WordFilterContent
          actions={actions}
          canManage={canManage}
          filters={data}
          importOpen={importOpen}
          onImportOpenChange={setImportOpen}
          onOpenSheet={openSheet}
          onSheetOpenChange={setSheetOpen}
          rows={rows}
          sheet={sheet}
          sheetOpen={sheetOpen}
        />
      </DataTableNavigationProvider>
    </div>
  );
};

export const AdminWordFilterRouteContent = (
  props: AdminWordFilterRouteProps,
) => (
  <RouteMessages namespaces={ADMIN_WORD_FILTER_NAMESPACES}>
    <WordFilterScreen {...props} />
  </RouteMessages>
);
