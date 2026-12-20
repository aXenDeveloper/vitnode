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
import { approvalTypeLabelKey } from "@/views/moderation/modcp/approvals/approval-labels";
import {
  contentTrashQueryOptions,
  ContentTrashRequestError,
  contentTrashTypesQueryOptions,
} from "@/views/moderation/modcp/trash/trash-query";
import { ContentTrashTableContent } from "@/views/moderation/modcp/trash/trash-table-content";

import type { AdminTableNavigate } from "../admin/table-search";
import type { ModcpRouteData } from "./route";
import type {
  ContentTrashRouteSearch,
  UncheckedContentTrashSearch,
} from "./trash-route-search";

import { useTableNavigation } from "../admin/table-navigation";
import { RouteMessages } from "../i18n/route-messages";
import { MODCP_NAMESPACES } from "./namespaces";
import {
  contentTrashRouteParams,
  contentTrashSearchFrom,
  contentTrashSearchParams,
} from "./trash-route-search";

/**
 * ModCP → Recycle Bin: what was deleted in the places the moderator looks
 * after, to restore as it was or delete for good, as far as their
 * `can_restore_trashed` and `can_purge_trashed` grants reach.
 */
export const ModcpTrashRouteContent = ({
  description,
  navigate,
  search,
  title,
}: ModcpRouteData & {
  navigate: AdminTableNavigate<ContentTrashRouteSearch>;
  search: UncheckedContentTrashSearch;
}) => {
  const t = useTranslations("core.moderation.modcp.trash");
  const query = useQuery(
    contentTrashQueryOptions(contentTrashRouteParams(search)),
  );
  const typesQuery = useQuery(contentTrashTypesQueryOptions());
  const navigation = useTableNavigation(
    search,
    navigate,
    contentTrashSearchParams,
    contentTrashSearchFrom,
  );
  const types = typesQuery.data?.types ?? [];
  // One provider: core's ModCP namespaces plus the namespace of every content
  // type's noun, so a row reads "Topic" rather than `forum.topic`.
  const namespaces = [
    ...new Set([
      ...MODCP_NAMESPACES,
      ...[
        ...types,
        ...(query.data?.edges ?? []).map(row => ({
          contentTypeId: row.contentTypeId,
          pluginId: row.pluginId,
        })),
      ].map(type => {
        const key = approvalTypeLabelKey(type);

        return key.slice(0, key.lastIndexOf("."));
      }),
    ]),
  ].slice(0, MAX_NAMESPACES);
  const forbidden =
    query.error instanceof ContentTrashRequestError &&
    query.error.status === 403;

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
              canPurge={typesQuery.data?.canPurge ?? false}
              canRestore={typesQuery.data?.canRestore ?? false}
              data={query.data}
              types={types}
            />
          </DataTableNavigationProvider>
        )}
      </div>
    </RouteMessages>
  );
};
