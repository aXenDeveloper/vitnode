import { ArrowClockwiseIcon } from "@phosphor-icons/react/ssr";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import React from "react";
import { useTranslations } from "use-intl";

import type { DataTableNavigation } from "@/components/table/navigation";
import type {
  ContentFrontendRegistry,
  RegisteredFrontendContentType,
} from "@/content/index";
import type { ContentColumnSpec } from "@/content/index";
import type { ContentLabelTranslator } from "@/content/index";
import type { ContentLabels } from "@/views/admin/views/content/content-labels";
import type { ContentRowData } from "@/views/admin/views/content/table/cells";

import { ContentDataTable } from "@/components/table/content";
import { DataTableSkeleton } from "@/components/table/data-table-content";
import { DataTableNavigationProvider } from "@/components/table/navigation";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  buildContentColumnSpec,
  CONTENT_PERMISSIONS,
  contentEditHref,
} from "@/content/index";
import { useLastPresent } from "@/hooks/use-last-present";
import {
  contentLabelsFrom,
  contentNounArgs,
} from "@/views/admin/views/content/content-labels";
import { contentBulkActions } from "@/views/admin/views/content/table/bulk-actions-model";
import {
  buildContentTableColumns,
  contentTableColumnCount,
  contentTableOrder,
  contentTableSearchEnabled,
} from "@/views/admin/views/content/table/columns";
import { contentListToolbarFilters } from "@/views/admin/views/content/table/list-filters";

import type { AdminTableNavigate } from "../table-search";
import type {
  ContentListParams,
  ContentListRouteSearch,
  UncheckedContentListSearch,
} from "./route-search";
import type { ContentDuplicatedRecord } from "./row-actions";

import { useLocale } from "../../i18n/locale";
import { useAdminPermission } from "../permissions";
import { ContentBulkActions } from "./bulk-actions";
import { ContentCreateAction } from "./create-action";
import { useContentListLiveRefresh } from "./list-live";
import { contentListPageQuery } from "./query";
import {
  contentListRouteParams,
  contentListSearchFrom,
  contentListSearchParams,
} from "./route-search";
import { ContentRowActions } from "./row-actions";
import { ContentFormDialogSlot } from "./slot-render";
import { contentAdminSlots } from "./slots";

/** What the list screen needs on top of the route data the loader returned. */
export interface ContentListScreenProps {
  contentTypeId: string;
  /** How a table control changes the URL - the Stage 7 seam. */
  navigate: AdminTableNavigate<ContentListRouteSearch>;

  params?: ContentListParams;
  /** This installation's content types, with their override components. */
  registry: ContentFrontendRegistry;
  /** The route's search, as the router hands it back on every navigation. */
  search: UncheckedContentListSearch;
}

interface ContentListTableProps extends Pick<
  ContentListScreenProps,
  "navigate" | "search"
> {
  columnSpecs: ContentColumnSpec[];
  entry: RegisteredFrontendContentType;
  labels: ContentLabels;
  params: ContentListParams;
}

const ContentListTable = ({
  columnSpecs,
  entry,
  labels,
  navigate,
  params,
  search,
}: ContentListTableProps) => {
  const { definition, pluginId, registration } = entry;
  const t = useTranslations("core.content");
  const locale = useLocale();
  const { data, isFetching, isRefetchError, refetch } = useSuspenseQuery(
    contentListPageQuery({ definition, locale, params, pluginId }),
  );
  useContentListLiveRefresh(definition.id);
  const canDelete = useAdminPermission({
    module: definition.permissionModule,
    permission: CONTENT_PERMISSIONS.delete,
    plugin: pluginId,
  });
  const canPublish = useAdminPermission({
    module: definition.permissionModule,
    permission: CONTENT_PERMISSIONS.publish,
    plugin: pluginId,
  });
  const canHide = useAdminPermission({
    module: definition.permissionModule,
    permission: CONTENT_PERMISSIONS.hide,
    plugin: pluginId,
  });
  const canMove = useAdminPermission({
    module: definition.permissionModule,
    permission: CONTENT_PERMISSIONS.move,
    plugin: pluginId,
  });
  const routerNavigate = useNavigate();
  const [duplicated, setDuplicated] =
    React.useState<ContentDuplicatedRecord | null>(null);
  const shownDuplicated = useLastPresent(duplicated);
  const formDialog = contentAdminSlots().FormDialog;
  const isNarrowed =
    Boolean(params.search) || Object.keys(params.filters).length > 0;
  const bulkActions = contentBulkActions({
    canDelete,
    canHide,
    canMove,
    canPublish,
    move: definition.move.enabled,
    publication: definition.publication.enabled,
    visibility: definition.visibility.enabled,
  });

  const navigation = React.useMemo<DataTableNavigation>(
    () => ({
      navigate: async nextSearch => {
        await navigate({
          resetScroll: false,
          search: contentListSearchFrom(nextSearch, definition),
        });
      },
      searchParams: contentListSearchParams(search, definition),
    }),
    [definition, navigate, search],
  );

  const onDuplicated = React.useCallback(
    (copy: ContentDuplicatedRecord) => {
      if (definition.admin.edit.mode === "page") {
        void routerNavigate({
          to: contentEditHref(definition, copy.id),
        });

        return;
      }

      setDuplicated(copy);
    },
    [definition, routerNavigate],
  );

  const filters = React.useMemo(
    () =>
      contentListToolbarFilters(definition, {
        all: t("filters.all"),
        status: {
          draft: t("status.draft"),
          label: t("status.label"),
          published: t("status.published"),
        },
        visibility: {
          hidden: t("visibility.hidden"),
          label: t("visibility.label"),
          visible: t("visibility.visible"),
        },
      }),
    [definition, t],
  );

  const columns = React.useMemo(
    () =>
      buildContentTableColumns({
        columnSpecs,
        hrefOf:
          definition.admin.edit.mode === "page"
            ? row => contentEditHref(definition, row.id)
            : undefined,
        labels: {
          empty: t("table.empty_value"),
          ...(definition.visibility.enabled
            ? {
                hidden: t("visibility.hidden_record", {
                  name: labels.singular,
                }),
              }
            : {}),
          status: {
            draft: t("status.draft"),
            published: t("status.published"),
          },
        },
        registration,
        renderRowActions: (row: ContentRowData) => (
          <ContentRowActions
            entry={entry}
            labelField={labels.labelField}
            locale={locale}
            onDuplicated={onDuplicated}
            row={row}
            singular={labels.singular}
          />
        ),
      }),
    [
      columnSpecs,
      definition,
      entry,
      labels.labelField,
      labels.singular,
      locale,
      onDuplicated,
      registration,
      t,
    ],
  );

  return (
    <DataTableNavigationProvider value={navigation}>
      <div aria-busy={isFetching} className="flex flex-col gap-4">
        {isRefetchError ? (
          <Alert variant="warning">
            <AlertTitle>{t("list_refresh.title")}</AlertTitle>
            <AlertDescription>{t("list_refresh.desc")}</AlertDescription>
            <div>
              <Button
                isLoading={isFetching}
                onClick={() => {
                  void refetch();
                }}
                size="sm"
                variant="outline"
              >
                <ArrowClockwiseIcon aria-hidden="true" />
                {t("list_refresh.retry")}
              </Button>
            </div>
          </Alert>
        ) : null}
        <ContentDataTable<ContentRowData>
          bulkActions={
            bulkActions.length > 0 ? (
              <ContentBulkActions
                actions={bulkActions}
                entry={entry}
                labels={labels}
                rows={data.edges}
              />
            ) : undefined
          }
          columns={columns}
          customNoResults={
            isNarrowed
              ? undefined
              : {
                  description: t("empty.desc"),
                  title: t("empty.title", contentNounArgs(labels.plural)),
                }
          }
          edges={data.edges}
          filters={filters.length > 0 ? filters : undefined}
          id={`content-${definition.id}`}
          order={contentTableOrder(definition)}
          pageInfo={data.pageInfo}
          search={contentTableSearchEnabled(definition)}
        />
      </div>

      {shownDuplicated && formDialog ? (
        <ContentFormDialogSlot
          action="edit"
          dialog={formDialog}
          entry={entry}
          key={String(shownDuplicated.id)}
          onOpenChange={open => {
            if (!open) setDuplicated(null);
          }}
          open={duplicated !== null}
          row={{ labels: {}, ...shownDuplicated.row }}
          singular={labels.singular}
          title={shownDuplicated.title}
        >
          {null}
        </ContentFormDialogSlot>
      ) : null}
    </DataTableNavigationProvider>
  );
};

/**
 * The create button, for the shell's heading.
 *
 * Separate from the table so it renders while the rows are still arriving - the
 * one control on this screen that does not depend on them.
 */
export const ContentListActions = ({
  registry,
  contentTypeId,
}: Pick<ContentListScreenProps, "contentTypeId" | "registry">) => {
  const entry = registry.byId(contentTypeId);
  const t = useTranslations() as unknown as ContentLabelTranslator;

  if (!entry) return null;

  return (
    <ContentCreateAction
      entry={entry}
      singular={contentLabelsFrom(entry, t).singular}
    />
  );
};

/**
 * The list, with its own loading boundary.
 *
 * The boundary is here rather than around the whole screen on purpose: the
 * heading, the breadcrumb and the create button are known before any request,
 * so a list that is still loading shows a table-shaped skeleton under a real
 * heading rather than replacing the page. The fallback matches
 * `ContentTableView`'s column count and toolbar rule, and it is a boundary for
 * this screen, not a second global strategy.
 */
export const ContentListScreen = ({
  contentTypeId,
  navigate,
  params,
  registry,
  search,
}: ContentListScreenProps) => {
  const entry = registry.byId(contentTypeId);
  const t = useTranslations() as unknown as ContentLabelTranslator;

  // The loader already answered `notFound()` for an unresolvable path, so this
  // is unreachable in a mounted route - and it is what lets everything below
  // read a resolved entry rather than an optional one.
  if (!entry) return null;

  const labels = contentLabelsFrom(entry, t);

  /**
   * The loader's parameters, or the same arithmetic run again.
   *
   * `contentListRouteParams` is total and idempotent, so re-running it on the
   * search the loader was given produces the identical request - which is what
   * makes the fallback a guarantee rather than a guess.
   */
  const listParams = params ?? contentListRouteParams(search, entry.definition);
  const columnSpecs = buildContentColumnSpec({
    definition: entry.definition,
    labelEnum: labels.labelEnum,
    labelField: labels.labelField,
  });

  return (
    <React.Suspense
      fallback={
        <DataTableSkeleton
          columns={contentTableColumnCount(columnSpecs)}
          toolbar={
            contentTableSearchEnabled(entry.definition) ||
            entry.definition.publication.enabled
          }
        />
      }
    >
      <ContentListTable
        columnSpecs={columnSpecs}
        entry={entry}
        labels={labels}
        navigate={navigate}
        params={listParams}
        search={search}
      />
    </React.Suspense>
  );
};
