import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import React from "react";

import type { WordFilterSheetState } from "@/views/admin/views/core/moderation/word-filter/word-filter-content";

import {
  AdminStaffPermissionGate,
  useAdminStaffPermission,
} from "@/components/staff-permission/provider";
import { PageTitle } from "@/components/ui/page-title";
import {
  adminWordFiltersQueryOptions,
  adminWordFiltersQueryRoot,
  deleteAdminWordFilter,
  saveAdminWordFilter,
} from "@/views/admin/views/core/moderation/word-filter/word-filter-api";
import {
  CreateWordFilterButton,
  WordFilterContent,
} from "@/views/admin/views/core/moderation/word-filter/word-filter-content";
import { WordFilterTest } from "@/views/admin/views/core/moderation/word-filter/word-filter-test";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import { ADMIN_WORD_FILTER_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import type { AdminWordFilterRouteData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import { useAdminIdentity } from "../identity";
import { ADMIN_WORD_FILTER_NAMESPACES } from "./route";

const WordFilterScreen = ({ description, title }: AdminWordFilterRouteData) => {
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
  const openSheet = (state: WordFilterSheetState) => {
    setSheet(state);
    setSheetOpen(true);
  };
  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: adminWordFiltersQueryRoot(adminUserId),
    });
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageTitle desc={description} h1={title}>
        <AdminStaffPermissionGate {...ADMIN_WORD_FILTER_PERMISSIONS.manage}>
          <CreateWordFilterButton
            count={data.length}
            onCreate={() => {
              openSheet({ mode: "create" });
            }}
          />
        </AdminStaffPermissionGate>
      </PageTitle>

      <WordFilterContent
        canManage={canManage}
        filters={data}
        onDelete={async id => {
          const result = await deleteAdminWordFilter(id);
          if (!isAdminMutationError(result)) await refresh();

          return result;
        }}
        onOpenSheet={openSheet}
        onSave={async args => {
          const result = await saveAdminWordFilter(args);
          if (!isAdminMutationError(result)) await refresh();

          return result;
        }}
        onSheetOpenChange={setSheetOpen}
        sheet={sheet}
        sheetOpen={sheetOpen}
      />

      <WordFilterTest filters={data} />
    </div>
  );
};

export const AdminWordFilterRouteContent = (
  props: AdminWordFilterRouteData,
) => (
  <RouteMessages namespaces={ADMIN_WORD_FILTER_NAMESPACES}>
    <WordFilterScreen {...props} />
  </RouteMessages>
);
