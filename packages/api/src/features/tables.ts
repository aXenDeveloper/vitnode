import type { SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";

import { and, sql } from "drizzle-orm";
import { camelCase, index, unique, uniqueIndex } from "drizzle-orm/pg-core";

import { core_users } from "@/database/users";

import type { ColumnSpec } from "./columns";
import type { ResolvedFeature, ResolvedFeatureTable } from "./define";

import { calledOffValues, featureTableName, resolveFeature } from "./define";
import { personColumnOf } from "./people";

/** A feature's table, its columns reached by key. */
export type FeaturePgTable = PgTable & Record<string, AnyPgColumn>;

/** The constraint that stops a member from adding two rows to one parent. */
export const oncePerUserName = (table: string, key: string): string =>
  `${table}_${key}_once`;

type Builder = Parameters<
  Extract<
    Parameters<typeof camelCase.table.withRLS>[1],
    (...args: never) => unknown
  >
>[0];

/**
 * The rows that still take what they took: not cancelled and not rejected.
 * `undefined` for a table whose rows can't be called off.
 */
export const liveRows = (
  table: Pick<ResolvedFeatureTable, "columns">,
  columns: Readonly<Record<string, AnyPgColumn>>,
): SQL | undefined =>
  and(
    ...calledOffValues(table).map(
      // Written out: a migration and an index have no parameters.
      ({ key, value }) =>
        sql`${columns[key]} is distinct from ${sql.raw(`'${value.replaceAll("'", "''")}'`)}`,
    ),
  );

const withDefault = <Column extends { default: (value: never) => unknown }>(
  column: Column,
  value: unknown,
): Column =>
  value === undefined ? column : (column.default(value as never) as Column);

const columnOf = (
  t: Builder,
  column: ColumnSpec,
  target: () => AnyPgColumn,
) => {
  // Also the database's own: a column added later then fills the rows there are.
  const value = column.default;
  const base = (() => {
    switch (column.kind) {
      case "cart":
        return t.jsonb();
      case "choice":
        return withDefault(t.varchar({ length: 100 }), value);
      case "date":
        return t.date({ mode: "string" });
      case "datetime":
        return t.timestamp({ mode: "date", withTimezone: true });
      case "flag":
        return t.boolean().default(column.default === true);
      case "image":
        return t.varchar({ length: 1000 });
      case "int":
      case "rating":
        return withDefault(t.integer(), value);
      case "member":
        return t.integer().references(() => core_users.id, {
          onDelete: column.optional ? "set null" : "cascade",
        });
      case "number":
        return withDefault(
          t.numeric({
            mode: "number",
            precision: 14,
            scale: column.decimals ?? 2,
          }),
          value,
        );
      case "ref":
        return t
          .integer()
          .references(target, { onDelete: column.onDelete ?? "cascade" });
      case "text":
        return withDefault(t.varchar({ length: column.max ?? 200 }), value);
    }
  })();

  return column.optional ? base : base.notNull();
};

const buildTable = (
  feature: ResolvedFeature,
  table: ResolvedFeatureTable,
  built: ReadonlyMap<string, FeaturePgTable>,
): FeaturePgTable => {
  const name = featureTableName(feature.name, table.name);

  return camelCase.table.withRLS(
    name,
    t => ({
      id: t.serial().primaryKey(),
      createdAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
      userId: t
        .integer()
        .references(() => core_users.id, { onDelete: "set null" }),
      ...Object.fromEntries(
        Object.entries(table.columns).map(([key, column]) => [
          key,
          columnOf(t, column, () => {
            const target = built.get(column.table ?? "");
            if (!target)
              throw new Error(`Unknown table ${column.table ?? ""}.`);

            return target.id;
          }),
        ]),
      ),
    }),
    t => {
      const columns = t as unknown as Record<string, AnyPgColumn>;
      const live = liveRows(table, columns);
      // A cancelled booking leaves its day to somebody else.
      const only = (
        constraint: string,
        ...on: [AnyPgColumn, ...AnyPgColumn[]]
      ) =>
        live
          ? uniqueIndex(constraint)
              .on(...on)
              .where(live)
          : unique(constraint).on(...on);

      return [
        index(`${name}_user_idx`).on(columns.userId),
        ...Object.entries(table.columns).flatMap(([key, column]) => [
          ...(column.kind === "ref"
            ? [
                column.oncePerUser === true
                  ? only(
                      oncePerUserName(name, key),
                      columns[key],
                      columns[personColumnOf(table) ?? "userId"],
                    )
                  : index(`${name}_${key}_idx`).on(columns[key]),
              ]
            : []),
          ...(column.kind === "member"
            ? [index(`${name}_${key}_idx`).on(columns[key])]
            : []),
          ...(column.unique
            ? [unique(`${name}_${key}_key`).on(columns[key])]
            : []),
        ]),
        ...(table.unique.length > 0
          ? [
              only(
                `${name}_together_key`,
                ...(table.unique.map(key =>
                  key === "user" ? columns.userId : columns[key],
                ) as [AnyPgColumn, ...AnyPgColumn[]]),
              ),
            ]
          : []),
      ];
    },
  ) as unknown as FeaturePgTable;
};

/** The Drizzle tables of a feature, by the name it declares them with. */
export const buildFeatureTables = (
  feature: ResolvedFeature,
): ReadonlyMap<string, FeaturePgTable> => {
  const built = new Map<string, FeaturePgTable>();
  for (const table of feature.tables.values()) {
    built.set(table.name, buildTable(feature, table, built));
  }

  return built;
};

/**
 * The tables of one `src/features/<name>/server.ts`, for the schema file the
 * CLI writes for Drizzle Kit.
 */
export const featureSchema = (
  name: string,
  feature: unknown,
): Record<string, FeaturePgTable> =>
  Object.fromEntries(buildFeatureTables(resolveFeature(name, feature)));
