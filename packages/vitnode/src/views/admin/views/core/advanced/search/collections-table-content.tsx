import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { ColumnDef } from "@/components/table/data-table-content";

import { DateFormat } from "@/components/date-format";
import { AdminStaffPermissionGate } from "@/components/staff-permission/provider";
import { ContentDataTable } from "@/components/table/content";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ADMIN_SEARCH_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import {
  getSearchTypeRenderer,
  useSearchTypeLabel,
} from "@/views/search/registry";

import type { CollectionStatus, SearchCollection } from "./collection-status";
import type { SearchIndexActions } from "./search-index-mutations";

import {
  getCollectionCoverage,
  getCollectionCoverageBar,
  getCollectionIndexedCount,
  getCollectionStatus,
  isEngineOutOfSync,
} from "./collection-status";
import { ReindexCollectionAction } from "./reindex-action";
import { RemoveCollectionDocumentsAction } from "./remove-documents-action";

interface CollectionRow extends SearchCollection {
  id: number;
  label: string;
}

const statusStyles: Record<
  CollectionStatus,
  { bar: string; dot: string; text: string }
> = {
  indexed: {
    bar: "bg-success",
    dot: "bg-success",
    text: "text-success",
  },
  stale: {
    bar: "bg-warn",
    dot: "bg-warn",
    text: "text-warn",
  },
  empty: {
    bar: "bg-muted-foreground/30",
    dot: "bg-muted-foreground/50",
    text: "text-muted-foreground",
  },
  unmanaged: {
    bar: "bg-destructive",
    dot: "bg-destructive",
    text: "text-destructive",
  },
};

export const CollectionsTableContent = ({
  actions,
  collections,
  engine,
  labels,
  search,
}: {
  actions: SearchIndexActions;
  collections: SearchCollection[];
  /** The active engine's name, for the line naming an out-of-sync store. */
  engine: string;
  labels?: Map<string, string>;
  search?: string;
}) => {
  const t = useTranslations("core.search");
  const typeLabel = useSearchTypeLabel();

  const rows: CollectionRow[] = collections
    .map((collection, index) => ({
      ...collection,
      id: index,
      label:
        labels?.get(collection.itemType) ??
        typeLabel(getSearchTypeRenderer(collection.itemType)),
    }))
    .sort(
      (a, b) =>
        getCollectionIndexedCount(b) - getCollectionIndexedCount(a) ||
        a.label.localeCompare(b.label),
    );

  const term = search?.trim().toLowerCase();
  const edges = term
    ? rows.filter(
        row =>
          row.label.toLowerCase().includes(term) ||
          row.itemType.toLowerCase().includes(term),
      )
    : rows;

  const columns: ColumnDef<CollectionRow>[] = [
    {
      accessorKey: "itemType",
      header: t("admin.collections.columns.collection"),
      cell: ({ row }) => {
        const Icon = getSearchTypeRenderer(row.itemType).icon;
        const status = getCollectionStatus(row);
        const styles = statusStyles[status];

        return (
          <div className="flex items-center gap-3">
            <span className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-lg">
              <Icon aria-hidden className="size-4" weight="duotone" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-foreground truncate font-medium">
                {row.label}
              </p>
              <span
                className={cn("flex items-center gap-1.5 text-xs", styles.text)}
              >
                <span className={cn("size-1.5 rounded-full", styles.dot)} />
                {t(`admin.collections.status.${status}`)}
                <span className="text-muted-foreground truncate">
                  <span aria-hidden>· </span>
                  {row.pluginId}
                </span>
              </span>
              {status === "unmanaged" && (
                <p className="text-muted-foreground text-xs text-pretty">
                  {t("admin.collections.noIndexerDesc")}
                </p>
              )}
              {isEngineOutOfSync(row) && (
                <p className="text-muted-foreground text-xs text-pretty first-letter:uppercase">
                  {t("admin.collections.engineOutOfSync", {
                    count: row.engineDocuments ?? 0,
                    documents: row.documents,
                    engine,
                  })}
                </p>
              )}
            </div>
          </div>
        );
      },
    },
    {
      id: "items",
      header: t("admin.collections.columns.items"),
      cell: ({ row }) => (
        <div className="tabular-nums">
          <span className="text-foreground font-medium">
            {getCollectionIndexedCount(row)}
          </span>
          <span className="text-muted-foreground"> / {row.total ?? "—"}</span>
          {row.languages.length > 0 && (
            <div className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-2 text-xs">
              {row.languages.map(language => (
                <span key={language.languageCode}>
                  {language.languageCode} {language.documents}
                </span>
              ))}
            </div>
          )}
        </div>
      ),
    },
    {
      id: "coverage",
      header: t("admin.collections.columns.coverage"),
      className: "w-52",
      cell: ({ row }) => {
        const coverage = getCollectionCoverage(row);
        const bar = getCollectionCoverageBar(row);
        const styles = statusStyles[getCollectionStatus(row)];

        if (coverage === null || bar === null) {
          return (
            <span className="text-muted-foreground text-sm">
              {t("admin.collections.noIndexer")}
            </span>
          );
        }

        return (
          <div className="flex items-center gap-3">
            <div className="bg-muted h-1.5 w-full max-w-40 overflow-hidden rounded-full">
              <div
                className={cn("h-full rounded-full", styles.bar)}
                style={{ width: `${bar}%` }}
              />
            </div>
            <span className="text-muted-foreground w-12 shrink-0 text-end text-sm tabular-nums">
              {coverage}%
            </span>
          </div>
        );
      },
    },
    {
      accessorKey: "lastIndexedAt",
      header: t("admin.collections.columns.lastIndexed"),
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm">
          {row.lastIndexedAt ? (
            <DateFormat date={row.lastIndexedAt} />
          ) : (
            t("admin.never")
          )}
        </span>
      ),
    },
    {
      id: "actions",
      header: "",
      align: "right",
      cell: ({ row }) => (
        <AdminStaffPermissionGate {...ADMIN_SEARCH_PERMISSIONS.manage}>
          {row.hasIndexer ? (
            <ReindexCollectionAction
              itemType={row.itemType}
              label={row.label}
              onRebuild={actions.rebuild}
            />
          ) : (
            <RemoveCollectionDocumentsAction
              itemType={row.itemType}
              label={row.label}
              onClear={actions.clearCollection}
            />
          )}
        </AdminStaffPermissionGate>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("admin.collections.title")}</CardTitle>
        <CardDescription>{t("admin.collections.desc")}</CardDescription>
        <CardAction className="text-muted-foreground self-center text-sm tabular-nums">
          {t("admin.collections.count", {
            shown: edges.length,
            total: collections.length,
          })}
        </CardAction>
      </CardHeader>
      <CardContent>
        <ContentDataTable<CollectionRow>
          columns={columns}
          customNoResults={{
            illustration: "files",
            title: t("admin.collections.empty"),
            description: t("admin.collections.emptyDesc"),
          }}
          edges={edges}
          id="collections-table"
          order={{ defaultOrder: { column: "itemType", order: "asc" } }}
          pageInfo={{
            count: edges.length,
            currentPage: 1,
            pageSize: edges.length || 1,
            totalPages: 1,
            endCursor: null,
            hasNextPage: false,
            hasPreviousPage: false,
            startCursor: null,
            totalCount: collections.length,
          }}
          search
          searchPlaceholder={t("admin.collections.searchPlaceholder")}
        />
      </CardContent>
    </Card>
  );
};
