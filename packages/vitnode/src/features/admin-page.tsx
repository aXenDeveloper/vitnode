import type { FeatureTableView } from "@vitnode/api/features/client";

import {
  ArrowSquareOutIcon,
  CaretDownIcon,
  ListBulletsIcon,
} from "@phosphor-icons/react/ssr";
import { humanize } from "@vitnode/api/features/columns";
import {
  FEATURE_PERMISSION,
  FEATURES_PLUGIN_ID,
} from "@vitnode/api/features/plugin-id";
import { tablePath } from "@vitnode/api/routing/path";
import React from "react";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import {
  tableColumnsClassName,
  tablePanelClassName,
  tableSurfaceClassName,
} from "@/components/table/data-table-content";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { PageTitle } from "@/components/ui/page-title";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { useAdminUser } from "@/tanstack/admin/permissions";
import { requireAdminPermission } from "@/tanstack/admin/screen";
import { HrefLink } from "@/tanstack/link/href-link";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

import type { FeatureSite } from "./context";
import type { AnyRow, FeatureTable } from "./types";

import { adminFeature } from "./admin-name";
import {
  FeatureSiteContext,
  StaffContext,
  useFeatureView,
  useRows,
  useTableView,
} from "./context";
import { Action, Create, Editable } from "./controls";
import {
  featureListOptions,
  filtersInSearch,
  knownFilters,
  useFeatureFilters,
} from "./data";
import { defaultFilters, Filters, SortMenu } from "./filters";
import { RowMenu, WinnerBadge } from "./row-menu";
import { RowImage } from "./rows";
import {
  FeatureValue,
  fieldOf,
  imageColumnOf,
  rowHrefOf,
  startsFromForm,
  subjectColumnOf,
  titleColumnOf,
  titleOf,
} from "./values";

/** What fits a screen beside the sidebar; the rest is in the row's form. */
const MAX_COLUMNS = 6;

/**
 * The columns of the list: what sets rows apart at a glance, longer texts last.
 * One that no row fills in says nothing.
 */
export const listedColumns = (
  view: FeatureTableView,
  rows: readonly AnyRow[],
): string[] => {
  const named = subjectColumnOf(view) ?? titleColumnOf(view);
  const keys = Object.keys(view.columns).filter(
    key =>
      key !== named &&
      view.columns[key].kind !== "image" &&
      rows.some(
        row => !["", null, undefined].includes(fieldOf(row, key) as string),
      ),
  );

  return [
    ...keys.filter(key => !view.columns[key].multiline),
    ...keys.filter(key => view.columns[key].multiline),
  ].slice(0, MAX_COLUMNS);
};

const Cell = ({
  column,
  row,
  table,
}: {
  column: string;
  row: AnyRow;
  table: FeatureTable;
}) => {
  const t = useTranslations("core.features");
  const feature = useFeatureView();
  const view = useTableView(table);
  const { kind, multiline } = view.columns[column];
  if (kind === "choice") {
    return <Editable field={column} in={table} row={row} />;
  }
  if (kind === "flag") {
    const isOn = fieldOf(row, column) === true;

    return (
      <Badge variant={isOn ? "info" : "outline"}>
        {isOn ? t("yes") : t("no")}
      </Badge>
    );
  }
  const value = (
    <FeatureValue column={column} row={row} table={view} view={feature} />
  );

  return multiline ? (
    <p className="line-clamp-2 max-w-72 min-w-48 whitespace-normal">{value}</p>
  ) : (
    value
  );
};

const AdminRow = ({
  columns,
  row,
  table,
}: {
  columns: readonly string[];
  row: AnyRow;
  table: FeatureTable;
}) => {
  const feature = useFeatureView();
  const view = useTableView(table);
  const title = titleOf(feature, table.name, row);
  const href = rowHrefOf(feature, table.name, row);

  return (
    <TableRow>
      <TableCell className="font-medium">
        <div className="flex items-center gap-3">
          {imageColumnOf(view) !== undefined && (
            <div className="w-14 shrink-0 overflow-hidden rounded-md">
              <RowImage of={table} row={row} />
            </div>
          )}
          <div className="flex flex-col gap-0.5">
            <span className="flex items-center gap-2">
              {href === undefined ? (
                title
              ) : (
                <HrefLink className="hover:underline" href={href}>
                  {title}
                </HrefLink>
              )}
              <WinnerBadge row={row} />
            </span>
            <span className="text-muted-foreground text-xs font-normal">
              {row.user && view.create !== "staff" && (
                <>{row.user.fullName ?? row.user.name} · </>
              )}
              <DateFormat date={row.createdAt} />
            </span>
          </div>
        </div>
      </TableCell>
      {columns.map(column => (
        <TableCell className="tabular-nums" key={column}>
          <Cell column={column} row={row} table={table} />
        </TableCell>
      ))}
      <TableCell>
        <div className="flex items-center justify-end gap-2">
          {Object.keys(view.actions).map(action => (
            <Action do={action} in={table} key={action} row={row} />
          ))}
          <RowMenu row={row} table={table} title={title} />
        </div>
      </TableCell>
    </TableRow>
  );
};

/** All rows of a table as the staff of a feature see them, in the AdminCP. */
const AdminRows = ({ table }: { table: FeatureTable }) => {
  const t = useTranslations("core.features");
  const feature = useFeatureView();
  const view = useTableView(table);
  const { hasMore, isLoadingMore, loadMore, rows, staff } = useRows(table, {});
  const [{ sort: _sort, ...active }] = useFeatureFilters(table.name);
  const columns = listedColumns(view, rows);
  const isFiltered = Object.keys(active).length > 0;

  return (
    <StaffContext value={staff}>
      <div className={tableSurfaceClassName}>
        {(rows.length > 0 || isFiltered) && (
          <div className="flex flex-wrap items-center gap-3 px-2.5 pt-1.5 pb-3">
            <Filters
              by={defaultFilters(feature.tables, table.name)}
              of={table}
              search={Object.values(view.columns).some(
                ({ kind }) => kind === "text",
              )}
            />
            <SortMenu of={table} />
          </div>
        )}
        <div className={tablePanelClassName}>
          {rows.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ListBulletsIcon aria-hidden weight="duotone" />
                </EmptyMedia>
                <EmptyTitle render={<h2 />}>
                  {isFiltered
                    ? t("no_matches")
                    : (view.labels.empty ?? t("empty"))}
                </EmptyTitle>
              </EmptyHeader>
              {!isFiltered && startsFromForm(view) && (
                <EmptyContent>
                  <Create in={table} />
                </EmptyContent>
              )}
            </Empty>
          ) : (
            <Table className={tableColumnsClassName}>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    {view.columns[
                      subjectColumnOf(view) ?? titleColumnOf(view) ?? ""
                    ]?.label ?? humanize(table.name)}
                  </TableHead>
                  {columns.map(column => (
                    <TableHead key={column}>
                      {view.columns[column].label}
                    </TableHead>
                  ))}
                  <TableHead>
                    <span className="sr-only">{t("edit")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(row => (
                  <AdminRow
                    columns={columns}
                    key={row.id}
                    row={row}
                    table={table}
                  />
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </div>
      {hasMore && (
        <div className="flex justify-center">
          <Button
            isLoading={isLoadingMore}
            onClick={() => void loadMore()}
            variant="outline"
          >
            <CaretDownIcon aria-hidden />
            {t("show_more")}
          </Button>
        </div>
      )}
    </StaffContext>
  );
};

/** The route module of the AdminCP page that lists one of a feature's tables. */
export const featureAdminModule = ({
  table: name,
  view: siteView,
  ...site
}: FeatureSite & { table: string }) => {
  const view = { ...siteView, name: adminFeature(siteView.name) };
  const table = { feature: view.name, name };
  const href = `/${siteView.name}`;

  const AdminFeatureRoute = () => {
    const t = useTranslations("core.features");
    const admin = useAdminUser();
    const value = React.useMemo(
      () => ({ ...site, admin: admin ?? undefined, view }),
      [admin],
    );

    return (
      <FeatureSiteContext value={value}>
        <div className="flex flex-col gap-6 p-4 md:p-6">
          <PageTitle
            className="mb-0"
            desc={view.description}
            h1={humanize(name)}
          >
            <Button render={<HrefLink href={href} />} variant="outline">
              <ArrowSquareOutIcon aria-hidden />
              {t("open_page")}
            </Button>
            {startsFromForm(view.tables[name]) && <Create in={table} />}
          </PageTitle>
          <AdminRows table={table} />
        </div>
      </FeatureSiteContext>
    );
  };

  return {
    default: AdminFeatureRoute,
    route: defineAdminRoute<object, Record<string, unknown>>({
      breadcrumb: adminBreadcrumb({
        overrideLastLabel: humanize(name),
        segments: ["features", siteView.name, tablePath(name)],
      }),
      head: () => ({ title: `${humanize(name)} - ${siteView.title}` }),
      load: async ({ context, search }) => {
        requireAdminPermission(context.adminAccess, {
          module: siteView.name,
          permission: FEATURE_PERMISSION,
          plugin: FEATURES_PLUGIN_ID,
        });
        await context.queryClient
          .infiniteQuery(
            featureListOptions(
              view.name,
              name,
              knownFilters(view.tables[name], filtersInSearch(search, name)),
            ),
          )
          // The page asks again, and shows the error if that fails too.
          .catch(() => undefined);

        return {};
      },
      parseSearch: input => (input ?? {}) as Record<string, unknown>,
    }),
  };
};
