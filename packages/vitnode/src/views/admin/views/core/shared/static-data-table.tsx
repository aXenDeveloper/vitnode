import type React from "react";

import type { DataTableNavigation } from "@/components/table/navigation";

import { ContentDataTable } from "@/components/table/content";
import { DataTableNavigationProvider } from "@/components/table/navigation";

/** For a table with every row at hand: it never reads or writes the URL. */
export const STATIC_TABLE_NAVIGATION: DataTableNavigation = {
  navigate: () => undefined,
  searchParams: new URLSearchParams(),
};

/** A `ContentDataTable` on {@link STATIC_TABLE_NAVIGATION}. */
export const StaticDataTable = <TRow extends { id: number | string }>(
  props: React.ComponentProps<typeof ContentDataTable<TRow>>,
) => (
  <DataTableNavigationProvider value={STATIC_TABLE_NAVIGATION}>
    <ContentDataTable<TRow> {...props} />
  </DataTableNavigationProvider>
);
