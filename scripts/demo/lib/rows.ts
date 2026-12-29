import type { DemoSql } from "../types";

/** Rows per statement: large enough to be quick, small enough to send. */
const BATCH = 500;

/**
 * Inserts `rows` in batches. `columns` maps each column to its Postgres type;
 * `suffix` goes after the `select`, such as an `on conflict` clause.
 */
export const insertRows = async <T extends Record<string, unknown>>(
  sql: DemoSql,
  table: string,
  columns: Record<Extract<keyof T, string>, string>,
  rows: readonly T[],
  suffix = "",
): Promise<void> => {
  const names = Object.keys(columns).map(name => `"${name}"`);
  const types = Object.entries<string>(columns).map(
    ([name, type]) => `"${name}" ${type}`,
  );
  for (let from = 0; from < rows.length; from += BATCH) {
    await sql(
      // `::text::jsonb`: the client would encode a jsonb parameter once more.
      `insert into ${table} (${names.join(", ")}) select ${names.join(", ")} from jsonb_to_recordset($1::text::jsonb) as r(${types.join(", ")}) ${suffix}`,
      [JSON.stringify(rows.slice(from, from + BATCH))],
    );
  }
};

/** Reserves `count` ids of `table`, so they can be recorded before they are used. */
export const reserveIds = async (
  sql: DemoSql,
  table: string,
  count: number,
): Promise<number[]> => {
  if (count === 0) return [];
  const rows = await sql(
    `select nextval(pg_get_serial_sequence($1, 'id'))::int as id from generate_series(1, $2::int)`,
    [table, count],
  );

  return rows.map(row => Number(row.id));
};

/** `ids` as a Postgres array literal, for `any($1::int[])`. */
export const idList = (ids: readonly (number | string)[]): string =>
  `{${ids.join(",")}}`;
