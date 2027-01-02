import type { ColumnSpec } from "./columns";
import type {
  FeatureActor,
  FeatureLabels,
  FeatureReader,
  ResolvedFeature,
  ResolvedFeatureTable,
} from "./define";

import { columnLabel, hasPreview, isCreateField } from "./define";
import { isStaffOnly } from "./people";

/** A named action as a page shows it. */
export interface FeatureActionView {
  confirm?: string;
  label: string;
}

/** A table as a page needs it to draw forms and lists: no rules, no starting rows. */
export interface FeatureTableView {
  actions: Record<string, FeatureActionView>;
  columns: Record<string, ColumnSpec & { label: string }>;
  /** `people` for those a rule names, which the server knows. */
  create: "people" | FeatureActor;
  /** Whether guests may add rows too. */
  guests: boolean;
  /** The columns the form that adds a row asks for. */
  createFields: string[];
  labels: FeatureLabels;
  /** Whether the server can say what a row would cost before it is added. */
  hasPreview: boolean;
  /** What every row others see has in common, from `read.where`. */
  only: Record<string, unknown>;
  /** `people` for those a rule names besides the row's author. */
  read: "people" | FeatureReader;
  /** Whether each row has a page at `/{feature}/{id}`. */
  rowPages: boolean;
  /** The orders people can choose, as `order` declares them; the default first. */
  sorts: readonly string[];
  /** Who edits rows. Those a rule names may change what staff may. */
  update: "people" | FeatureActor;
  /** The columns `update` is limited to, when it says so. */
  updateFields?: readonly string[];
}

/** One of a feature's other pages. */
export interface FeaturePageView {
  description?: string;
  name: string;
  nav: boolean;
  table: string;
  title: string;
}

/** What a feature's page is given about its tables, as plain JSON. */
export interface FeatureView {
  description?: string;
  name: string;
  /** The feature's other pages, at `/{feature}/{name}`. */
  pages: readonly FeaturePageView[];
  tables: Record<string, FeatureTableView>;
  /** The site's, which date columns are counted in. */
  timeZone: string;
  title: string;
}

/** The values all rows have that somebody else may see. */
const onlyOf = ({ read }: ResolvedFeatureTable): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(read.where).filter(
      ([key, value]) =>
        typeof value !== "object" &&
        read.others.every(({ by, people, where }) =>
          people.length === 0 && by !== "member" ? true : where[key] === value,
        ),
    ),
  );

/** The part of a declaration that may reach the browser. */
export const featureViewOf = (
  feature: ResolvedFeature,
  timeZone: string,
): FeatureView => ({
  ...(feature.description === undefined
    ? {}
    : { description: feature.description }),
  name: feature.name,
  pages: feature.pages.map(({ where: _, ...page }) => page),
  tables: Object.fromEntries(
    [...feature.tables.values()].map(table => [
      table.name,
      {
        actions: Object.fromEntries(
          Object.entries(table.actions).map(([key, { confirm, label }]) => [
            key,
            {
              ...(confirm === undefined ? {} : { confirm }),
              label: columnLabel(key, { kind: "flag", label }),
            },
          ]),
        ),
        columns: Object.fromEntries(
          Object.entries(table.columns).map(([key, column]) => [
            key,
            { ...column, label: columnLabel(key, column) },
          ]),
        ),
        create:
          table.create.by === "staff" && !isStaffOnly(table.create)
            ? "people"
            : table.create.by,
        createFields: Object.entries(table.columns)
          .filter(([key, column]) => isCreateField(table, key, column))
          .map(([key]) => key),
        guests: table.guests,
        hasPreview: hasPreview(table),
        labels: table.labels,
        only: onlyOf(table),
        read:
          !["everyone", "member"].includes(table.read.by) &&
          [table.read, ...table.read.others].some(
            ({ people }) => people.length > 0,
          )
            ? "people"
            : table.read.by,
        rowPages: table.rowPages,
        sorts: table.sorts,
        ...(table.update.fields ? { updateFields: table.update.fields } : {}),
        update:
          table.update.by === "staff" && !isStaffOnly(table.update)
            ? "people"
            : table.update.by,
      } satisfies FeatureTableView,
    ]),
  ),
  timeZone,
  title: feature.title,
});
