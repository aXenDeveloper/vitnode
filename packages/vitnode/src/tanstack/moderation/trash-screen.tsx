import {
  ArrowClockwiseIcon,
  LockKeyIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "use-intl";

import { DataTableNavigationProvider } from "@/components/table/navigation";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { MAX_NAMESPACES } from "@/routing/namespaces";
import { TablePendingSkeleton } from "@/tanstack/pending";
import { ContentTrashTableContent } from "@/views/admin/views/core/content/recycle-bin/trash-table-content";
import { approvalTypeLabelKey } from "@/views/moderation/modcp/approvals/approval-labels";
import {
  MODCP_TRASH_TRANSPORT,
  modcpTrashQueryOptions,
  ModcpTrashRequestError,
} from "@/views/moderation/modcp/trash/modcp-trash-query";

import type {
  AdminContentTrashRouteSearch,
  UncheckedAdminContentTrashSearch,
} from "../admin/content-trash/route-search";
import type { AdminTableNavigate } from "../admin/table-search";
import type { ModcpRouteData } from "./route";

import {
  adminContentTrashRouteParams,
  adminContentTrashSearchFrom,
  adminContentTrashSearchParams,
} from "../admin/content-trash/route-search";
import { useTableNavigation } from "../admin/table-navigation";
import { RouteMessages } from "../i18n/route-messages";
import { MODCP_NAMESPACES } from "./namespaces";

const MODCP_TRASH_NAMESPACES = [
  ...MODCP_NAMESPACES,
  "admin.content_trash",
] as const;

/** ModCP → Recycle Bin: restore what was deleted in the containers you moderate. */
export const ModcpTrashRouteContent = ({
  description,
  navigate,
  search,
  title,
}: ModcpRouteData & {
  navigate: AdminTableNavigate<AdminContentTrashRouteSearch>;
  search: UncheckedAdminContentTrashSearch;
}) => {
  const t = useTranslations("core.moderation.modcp.trash");
  const query = useQuery(
    modcpTrashQueryOptions(adminContentTrashRouteParams(search)),
  );
  const navigation = useTableNavigation(
    search,
    navigate,
    adminContentTrashSearchParams,
    adminContentTrashSearchFrom,
  );
  const edges = query.data?.edges ?? [];
  const types = [
    ...new Map(
      edges.map(row => [
        row.contentTypeId,
        {
          contentTypeId: row.contentTypeId,
          pluginId: row.pluginId,
          retentionDays: 0,
        },
      ]),
    ).values(),
  ];
  const namespaces = [
    ...new Set([
      ...MODCP_TRASH_NAMESPACES,
      ...types.map(type => {
        const key = approvalTypeLabelKey(type);

        return key.slice(0, key.lastIndexOf("."));
      }),
    ]),
  ].slice(0, MAX_NAMESPACES);
  const forbidden =
    query.error instanceof ModcpTrashRequestError && query.error.status === 403;

  return (
    <RouteMessages namespaces={namespaces}>
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-foreground text-2xl font-semibold tracking-tight text-balance md:text-3xl">
            {title}
          </h1>
          <p className="text-muted-foreground leading-relaxed text-pretty">
            {description}
          </p>
        </header>

        {query.isPending ? (
          <TablePendingSkeleton />
        ) : query.isError ? (
          <Empty role="alert">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                {forbidden ? (
                  <LockKeyIcon aria-hidden weight="duotone" />
                ) : (
                  <TrashIcon aria-hidden weight="duotone" />
                )}
              </EmptyMedia>
              <EmptyTitle>
                {forbidden ? t("forbidden.title") : t("load_error.title")}
              </EmptyTitle>
              <EmptyDescription>
                {forbidden ? t("forbidden.desc") : t("load_error.desc")}
              </EmptyDescription>
            </EmptyHeader>
            {forbidden ? null : (
              <EmptyContent>
                <Button
                  isLoading={query.isFetching}
                  onClick={() => void query.refetch()}
                  variant="outline"
                >
                  <ArrowClockwiseIcon aria-hidden weight="duotone" />
                  {t("load_error.retry")}
                </Button>
              </EmptyContent>
            )}
          </Empty>
        ) : (
          <DataTableNavigationProvider value={navigation}>
            <ContentTrashTableContent
              canPurge={false}
              canRestore
              data={query.data}
              transport={MODCP_TRASH_TRANSPORT}
              types={types}
            />
          </DataTableNavigationProvider>
        )}
      </div>
    </RouteMessages>
  );
};
