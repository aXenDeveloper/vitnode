import { useSuspenseQuery } from "@tanstack/react-query";

import { DataTableNavigationProvider } from "@/components/table/navigation";
import { PageTitle } from "@/components/ui/page-title";
import { MAX_NAMESPACES } from "@/routing/namespaces";
import { adminContentTrashTransport } from "@/views/admin/views/core/content/recycle-bin/trash-actions";
import {
  adminContentTrashQueryOptions,
  adminContentTrashTypesQueryOptions,
} from "@/views/admin/views/core/content/recycle-bin/trash-query";
import { ContentTrashTableContent } from "@/views/admin/views/core/content/recycle-bin/trash-table-content";
import { approvalTypeLabelKey } from "@/views/moderation/modcp/approvals/approval-labels";

import type { AdminTableNavigate } from "../table-search";
import type { AdminContentTrashRouteData } from "./route";
import type {
  AdminContentTrashRouteSearch,
  UncheckedAdminContentTrashSearch,
} from "./route-search";

import { RouteMessages } from "../../i18n/route-messages";
import { useAdminIdentity } from "../identity";
import { useTableNavigation } from "../table-navigation";
import { ADMIN_CONTENT_TRASH_NAMESPACES } from "./route";
import {
  adminContentTrashSearchFrom,
  adminContentTrashSearchParams,
} from "./route-search";

export interface AdminContentTrashRouteProps extends AdminContentTrashRouteData {
  navigate: AdminTableNavigate<AdminContentTrashRouteSearch>;
  search: UncheckedAdminContentTrashSearch;
}

/** AdminCP → Content → Recycle Bin. */
export const AdminContentTrashRouteContent = ({
  description,
  navigate,
  params,
  search,
  title,
}: AdminContentTrashRouteProps) => {
  const adminUserId = useAdminIdentity();
  const { data } = useSuspenseQuery(
    adminContentTrashQueryOptions({ adminUserId, params }),
  );
  const { data: types } = useSuspenseQuery(
    adminContentTrashTypesQueryOptions({ adminUserId }),
  );
  const navigation = useTableNavigation(
    search,
    navigate,
    adminContentTrashSearchParams,
    adminContentTrashSearchFrom,
  );

  // One provider: the screen's own namespaces plus the namespace of every
  // content type's noun, so a row reads "Topic" rather than `forum.topic`.
  const namespaces = [
    ...new Set([
      ...ADMIN_CONTENT_TRASH_NAMESPACES,
      ...[
        ...types.types,
        ...data.edges.map(row => ({
          contentTypeId: row.contentTypeId,
          pluginId: row.pluginId,
        })),
      ].map(type => {
        const key = approvalTypeLabelKey(type);

        return key.slice(0, key.lastIndexOf("."));
      }),
    ]),
  ].slice(0, MAX_NAMESPACES);

  return (
    <RouteMessages namespaces={namespaces}>
      <div className="p-6">
        <PageTitle desc={description} h1={title} />

        <DataTableNavigationProvider value={navigation}>
          <ContentTrashTableContent
            canPurge={types.canPurge}
            canRestore={types.canRestore}
            data={data}
            transport={adminContentTrashTransport(adminUserId)}
            types={types.types}
          />
        </DataTableNavigationProvider>
      </div>
    </RouteMessages>
  );
};
