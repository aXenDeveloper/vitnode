import type {
  FeatureTableView,
  FeatureView,
} from "@vitnode/api/features/client";
import type { PublicPerson } from "@vitnode/api/lib/public-people";

import React from "react";

import type { NavigationIcon } from "@/lib/navigation";
import type { AppFeaturePage } from "@/tanstack/features";

import { useSessionQuery } from "@/tanstack/auth/session-query";

import type { FeatureFilters } from "./data";
import type {
  AnyRow,
  FeatureName,
  FeatureTable,
  FeatureTablesOf,
} from "./types";

import {
  knownFilters,
  pageFilterOf,
  useFeatureFilters,
  useFeatureRows,
} from "./data";

/** Who looks at a page: a member, or an administrator in the AdminCP. */
export type FeatureVisitor = Pick<PublicPerson, "id" | "name">;

/** The feature a page belongs to, and which of its pages it is. */
export interface FeatureSite {
  /** The administrator who is signed in, on a page of the AdminCP. */
  admin?: FeatureVisitor;
  /** The feature's own, for a row without a picture. */
  icon?: NavigationIcon;
  /** The name of one of its `pages`; left out on the main one. */
  page?: string;
  pages: readonly AppFeaturePage[];
  view: FeatureView;
}

export const FeatureSiteContext = React.createContext<FeatureSite | null>(null);

/** Whether the viewer is staff of the feature, for what is inside a list. */
export const StaffContext = React.createContext(false);

export const useFeatureSite = (): FeatureSite => {
  const site = React.use(FeatureSiteContext);
  if (!site) {
    throw new Error(
      "VitNode’s feature components only work on a feature’s own page, src/features/<name>/page.tsx.",
    );
  }

  return site;
};

/** The feature whose page this is. */
export const useFeatureView = (): FeatureView => useFeatureSite().view;

/** A table’s columns, labels and actions. */
export const useTableView = (table: FeatureTable): FeatureTableView => {
  const { name, tables } = useFeatureView();
  if (table.name in tables) return tables[table.name];

  throw new Error(
    `The feature "${name}" has no table "${table.name}". It has: ${Object.keys(tables).join(", ")}.`,
  );
};

/** The signed-in member, or `null` for a guest. */
export const useViewer = (): FeatureVisitor | null => {
  const member = useSessionQuery().data?.user;

  return React.use(FeatureSiteContext)?.admin ?? member ?? null;
};

/**
 * The tables of this feature, typed from its `server.ts`, to pass to `Rows`
 * and `Create`.
 *
 * @example
 * ```tsx
 * const { ideas } = useFeature("ideas");
 *
 * return <Rows of={ideas} />;
 * ```
 */
export const useFeature = <Name extends FeatureName>(
  name: Name,
): FeatureTablesOf<Name> => {
  const view = useFeatureView();
  if (view.name !== name) {
    throw new Error(
      `useFeature("${name}") is on the page of "${view.name}". Use useFeature("${view.name}").`,
    );
  }

  return React.useMemo(
    () =>
      Object.fromEntries(
        Object.keys(view.tables).map(table => [
          table,
          { feature: view.name, name: table },
        ]),
      ) as unknown as FeatureTablesOf<Name>,
    [view],
  );
};

/**
 * A table's rows, for a page that draws them itself: `rows`, `hasMore`,
 * `loadMore()` and whether the viewer is `staff`. Filters in the URL apply,
 * `filters` on top.
 */
export const useRows = <Row extends AnyRow>(
  table: FeatureTable<Row>,
  filters?: FeatureFilters,
) => {
  const { page, view } = useFeatureSite();
  const [inUrl] = useFeatureFilters(table.name);

  return useFeatureRows(view, table, {
    // A page that says which rows it wants gets them wherever they belong.
    ...(filters === undefined ? pageFilterOf(view, table.name, page) : {}),
    ...knownFilters(view.tables[table.name], inUrl),
    ...filters,
  });
};
