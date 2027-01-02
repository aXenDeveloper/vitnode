import type { CartLine, ColumnSpec } from "./columns";
import type {
  FeatureSeedValue,
  ResolvedFeature,
  ResolvedFeatureTable,
} from "./define";

import { WEEKDAYS } from "./columns";
import { featureTableName, referencesOf, SEED_MOMENT } from "./define";
import { seedSearchStatement } from "./search";

const literal = (value: FeatureSeedValue | undefined): string => {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "object")
    return `${literal(JSON.stringify(value))}::jsonb`;
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";

  return `'${value.replaceAll("'", "''")}'`;
};

/** The id of a member by name, `NULL` on a site that has no such member. */
const memberNamed = (name: Parameters<typeof literal>[0]): string =>
  name === undefined || name === null
    ? "NULL"
    : `(SELECT "id" FROM "core_users" WHERE "name" = ${literal(name)} LIMIT 1)`;

const daysFromNow = (days: number): string =>
  `CURRENT_DATE ${days < 0 ? "-" : "+"} ${String(Math.abs(days))}`;

/** A starting value as SQL, days counted from when the migration runs. */
const seedValue = (
  { closed = [], kind }: ColumnSpec,
  value: Parameters<typeof literal>[0],
): string => {
  if (kind === "date" && typeof value === "number") {
    if (closed.length === 0) return daysFromNow(value);
    const weekdays = closed.map(day => WEEKDAYS.indexOf(day)).join(", ");

    return `(SELECT "day"::date FROM generate_series(${daysFromNow(value)}, ${daysFromNow(value + 6)}, INTERVAL '1 day') AS "day" WHERE EXTRACT(DOW FROM "day") NOT IN (${weekdays}) ORDER BY "day" LIMIT 1)`;
  }
  const moment =
    kind === "datetime" && typeof value === "string"
      ? SEED_MOMENT.exec(value)
      : null;
  if (kind === "member" && typeof value === "string") return memberNamed(value);
  if (!moment) return literal(value);
  const [, days, hours, minutes] = moment;

  return `(${daysFromNow(Number(days))} + TIME '${hours}:${minutes}')::timestamptz`;
};

/** What `authorJoins` does for members, for the starting rows that have one. */
const authorRows = (
  feature: ResolvedFeature,
  table: ResolvedFeatureTable,
  pgName: string,
): string => {
  const joined = feature.tables.get(table.authorJoins ?? "");
  const reference =
    joined && referencesOf(joined).find(entry => entry.table === table.name);
  if (!joined || !reference) return "";
  const defaults = Object.entries(joined.columns).flatMap(([key, column]) =>
    column.kind === "member"
      ? [[`"${key}"`, '"userId"']]
      : key === reference.key ||
          (column.default === undefined && column.kind !== "flag")
        ? []
        : [
            [
              `"${key}"`,
              // Who started something needs nobody's approval to be in it.
              literal(
                column.decision ? column.steps?.[1] : (column.default ?? false),
              ),
            ],
          ],
  );

  return `\n--> statement-breakpoint\nINSERT INTO "${featureTableName(feature.name, joined.name)}" (${[
    `"${reference.key}"`,
    '"userId"',
    ...defaults.map(([key]) => key),
  ].join(", ")}) SELECT ${[
    '"id"',
    '"userId"',
    ...defaults.map(([, value]) => value),
  ].join(", ")} FROM "${pgName}" WHERE "userId" IS NOT NULL;`;
};

/** The newest row is listed first, so the first one written is added last. */
const isAddedBackwards = ({ sorts }: ResolvedFeatureTable): boolean =>
  sorts[0] === "-createdAt";

/** A value of a starting row, its references as the ids those rows get. */
const withIds = (
  { tables }: ResolvedFeature,
  { kind, of, table }: ColumnSpec,
  value: FeatureSeedValue | undefined,
): FeatureSeedValue | undefined => {
  const target = tables.get(table ?? of ?? "");
  if (!target || !isAddedBackwards(target)) return value;
  const idOf = (place: number) => target.seed.length + 1 - place;
  if (kind === "cart" && Array.isArray(value)) {
    return (value as readonly CartLine[]).map(line => ({
      ...line,
      id: idOf(line.id),
    }));
  }

  return kind === "ref" && typeof value === "number" ? idOf(value) : value;
};

/**
 * The `INSERT` of each table's starting rows, by database table name, tables
 * that others refer to first. The migration that creates a table ends with it,
 * so the rows are added once, in every environment, and found by the search. A
 * list shows them in the order they are written in.
 */
export const seedStatements = (
  feature: ResolvedFeature,
): Record<string, string> => {
  const statements: Record<string, string> = {};
  const visit = (name: string, path: readonly string[] = []) => {
    const table = feature.tables.get(name);
    const pgName = featureTableName(feature.name, name);
    if (!table || pgName in statements || path.includes(name)) return;
    for (const reference of referencesOf(table)) {
      visit(reference.table, [...path, name]);
    }
    if (table.seed.length === 0) return;

    const keys = Object.entries(table.columns).filter(
      ([key, column]) =>
        column.default !== undefined ||
        column.kind === "flag" ||
        table.seed.some(row => key in row),
    );
    const named =
      !("by" in table.columns) && table.seed.some(row => "by" in row);
    const rows = table.seed.map(row => {
      const values = keys.map(([key, column]) =>
        seedValue(
          column,
          // A switch nobody mentions is off, as in the form.
          withIds(feature, column, row[key]) ??
            column.default ??
            (column.kind === "flag" ? false : undefined),
        ),
      );
      if (named) values.push(memberNamed(row.by));

      return `(${values.join(", ")})`;
    });
    if (isAddedBackwards(table)) rows.reverse();
    const names = keys.map(([key]) => `"${key}"`);
    if (named) names.push('"userId"');
    // `authorJoins` has added the author's own row already.
    const joined = [...feature.tables.values()].some(
      ({ authorJoins }) => authorJoins === name,
    );
    statements[pgName] =
      `INSERT INTO "${pgName}" (${names.join(", ")}) VALUES\n${rows.join(",\n")}${joined ? "\nON CONFLICT DO NOTHING" : ""};`;
    if (named) statements[pgName] += authorRows(feature, table, pgName);
    const indexed = seedSearchStatement(feature, table);
    if (indexed !== null) {
      statements[pgName] += `\n--> statement-breakpoint\n${indexed}`;
    }
  };
  for (const name of feature.tables.keys()) visit(name);

  return statements;
};
