import { getTableName, type Table } from "drizzle-orm";

import type { Db } from "@/api/lib/viewer";

type Row = Record<string, unknown>;
type Fields = Record<string, unknown>;

/** The rows a table answers with; a function can tell two reads apart by the fields they select. */
export type Answer =
  | ((fields: Fields | undefined) => readonly object[])
  | readonly object[];

/** A write the code under test asked for. */
export interface Write {
  kind: "delete" | "insert" | "update";
  table: string;
  values: Row;
}

const pick = (row: object, fields: Fields | undefined): Row =>
  fields
    ? Object.fromEntries(
        Object.keys(fields).map(key => [key, (row as Row)[key] ?? null]),
      )
    : { ...row };

/**
 * A database for rules that run in TypeScript after a read: every table answers
 * with its rows, cut to the selected fields and the limit, whatever the `where`
 * says. What a `where` leaves out has to be proven against Postgres, not here.
 * An inner join with a table that has no rows is empty, as it would be.
 */
export const createFakeDb = (seed: readonly [Table, Answer][] = []) => {
  const answers = new Map(
    seed.map(([table, answer]) => [getTableName(table), answer]),
  );
  const reads: string[] = [];
  const writes: Write[] = [];

  const rowsOf = (table: string, fields?: Fields): readonly object[] => {
    const answer = answers.get(table) ?? [];

    return typeof answer === "function" ? answer(fields) : answer;
  };

  /** Any other builder method keeps the query as it is. */
  const chain = (
    run: () => Row[],
    methods: Record<string, (...args: never[]) => unknown> = {},
  ): unknown => {
    const query: unknown = new Proxy(
      {},
      {
        get: (_, key) => {
          if (key === "then") {
            return async (
              resolve: (rows: Row[]) => unknown,
              reject: (reason: unknown) => unknown,
            ) => await Promise.resolve().then(run).then(resolve, reject);
          }

          return methods[String(key)] ?? (() => query);
        },
      },
    );

    return query;
  };

  const select = (fields?: Fields): unknown => {
    let from = "";
    let isEmpty = false;
    let size = Number.POSITIVE_INFINITY;
    const query = chain(
      () => {
        reads.push(from);

        return isEmpty
          ? []
          : rowsOf(from, fields)
              .slice(0, size)
              .map(row => pick(row, fields));
      },
      {
        from: (table: Table) => {
          from = getTableName(table);

          return query;
        },
        innerJoin: (table: Table) => {
          isEmpty ||= rowsOf(getTableName(table)).length === 0;

          return query;
        },
        limit: (limit: number) => {
          size = limit;

          return query;
        },
      },
    );

    return query;
  };

  const write = (kind: Write["kind"], table: Table, values: Row) => {
    const name = getTableName(table);
    writes.push({ kind, table: name, values });

    return chain(() =>
      kind === "insert"
        ? [{ createdAt: new Date(), id: 1, ...values }]
        : rowsOf(name).map(row => ({ ...row, ...values })),
    );
  };

  const db = {
    delete: (table: Table) => write("delete", table, {}),
    execute: async () => await Promise.resolve([]),
    insert: (table: Table) => ({
      values: (values: Row | Row[]) =>
        [values].flat().map(row => write("insert", table, row))[0],
    }),
    select,
    selectDistinct: select,
    transaction: async <T>(run: (tx: unknown) => Promise<T>): Promise<T> =>
      await run(db),
    update: (table: Table) => ({
      set: (values: Row) => write("update", table, values),
    }),
  };

  return {
    db: db as unknown as Db,
    reads,
    /** Replaces what a table answers from now on. */
    set: (table: Table, answer: Answer): void => {
      answers.set(getTableName(table), answer);
    },
    writes,
  };
};
