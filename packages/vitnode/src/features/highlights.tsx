import type { FeatureView } from "@vitnode/api/features/client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { listWhole } from "@vitnode/api/features/times";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { AppFeatureEntry } from "@/tanstack/features";

import { Card } from "@/components/ui/card";
import { navigationIconOf } from "@/lib/navigation-icons";
import { HIGHLIGHTS, highlightsGrid } from "@/tanstack/home/feature-highlights";
import { HrefLink } from "@/tanstack/link/href-link";
import { PageBlockHeader } from "@/tanstack/page-block";

import type { AnyRow, FeatureTable } from "./types";

import { FeatureSiteContext, useFeatureSite } from "./context";
import { featureHighlightsOptions, pageFilterOf, withHandles } from "./data";
import { RowCard, RowImage, Values } from "./rows";
import { fieldOf, imageColumnOf, rowHrefOf, titleOf } from "./values";

/** The table of a feature that visitors come to read: public, a page per row. */
const readTableOf = (
  { pages }: AppFeatureEntry,
  { tables }: FeatureView,
): string | undefined =>
  Object.entries(tables).find(
    ([name, { read, rowPages }]) =>
      rowPages && read === "everyone" && !listWhole(pages, name),
  )?.[0];

/** The page that lists a table: one of its own, or the feature's. */
const listHrefOf = (
  { name, pages }: AppFeatureEntry,
  table: string,
): string => {
  const page = pages.find(entry => entry.table === table);

  return page === undefined ? `/${name}` : `/${name}/${page.name}`;
};

/** One row across the whole width, such as the next match. */
const BigRow = ({ of: table, row }: { of: FeatureTable; row: AnyRow }) => {
  const { view } = useFeatureSite();
  const tableView = view.tables[table.name];
  const image = imageColumnOf(tableView);
  const hasPicture = image !== undefined && !!fieldOf(row, image);
  const title = titleOf(view, table.name, row);
  const href = rowHrefOf(view, table.name, row);

  return (
    <Card render={<article />} interactive={href !== undefined}>
      <div
        className={cn("grid", hasPicture && "@xl/block:grid-cols-[2fr_3fr]")}
      >
        {hasPicture && (
          <RowImage className="h-full rounded-none" of={table} row={row} />
        )}
        <div className="flex flex-col gap-4 p-5 @xl/block:p-8">
          <h3 className="text-2xl font-semibold text-balance @xl/block:text-3xl">
            {href === undefined ? (
              title
            ) : (
              <HrefLink href={href}>{title}</HrefLink>
            )}
          </h3>
          <Values
            hide={image === undefined ? [] : [image]}
            isShort
            of={table}
            row={row}
          />
        </div>
      </div>
    </Card>
  );
};

/** The first rows of one feature, on a page that is not its own. */
export const Highlights = ({ feature }: { feature: AppFeatureEntry }) => {
  const t = useTranslations("core.features");
  const { home } = feature;
  const { data } = useSuspenseQuery(
    featureHighlightsOptions(feature.name, async () => {
      const { featureViews } = await feature.views();
      const view = featureViews[feature.name];
      const table = home?.table ?? readTableOf(feature, view);

      if (table === undefined) return undefined;

      return {
        filters: {
          ...(home
            ? Object.fromEntries(
                Object.entries(home.where).map(([key, value]) => [
                  key,
                  String(value),
                ]),
              )
            : pageFilterOf(view, table)),
          limit: String(home?.limit ?? HIGHLIGHTS),
        },
        table,
        view,
      };
    }),
  );
  if (!data || data.rows.length === 0) return null;
  const { rows, table, view } = data;

  return (
    <FeatureSiteContext
      value={{
        icon: navigationIconOf(feature.icon),
        pages: feature.pages,
        view,
      }}
    >
      <PageBlockHeader
        href={listHrefOf(feature, table)}
        linkLabel={t("show_all")}
        title={home?.title ?? view.title}
      />
      {home?.limit === 1 ? (
        <BigRow
          of={{ feature: view.name, name: table }}
          row={withHandles(view, table, rows[0])}
        />
      ) : (
        <ul className={highlightsGrid}>
          {rows.map(row => (
            <li className="grid min-w-0 grid-cols-1" key={row.id}>
              <RowCard
                footer={null}
                of={{ feature: view.name, name: table }}
                row={withHandles(view, table, row)}
              />
            </li>
          ))}
        </ul>
      )}
    </FeatureSiteContext>
  );
};
