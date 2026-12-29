import type { Table } from "drizzle-orm";

import { getTableName } from "drizzle-orm";

import type { createMemoryDb } from "./memory-db";

type MemoryDb = ReturnType<typeof createMemoryDb>["db"];
type Facade = Pick<
  MemoryDb,
  "delete" | "insert" | "select" | "selectDistinct" | "update"
>;

/** A transaction that waits to begin. */
export interface HeldTransaction {
  /** Settles once the code under test has asked for the transaction. */
  reached: Promise<void>;
  release: () => void;
}

const deferred = () => {
  let resolve = () => {};
  const promise = new Promise<void>(done => {
    resolve = done;
  });

  return { promise, resolve };
};

/**
 * A memory database that can be stopped between two steps and that writes down
 * what `memory-db` leaves out.
 *
 * `memory-db` ignores `.for()`, and its transactions see each other's
 * uncommitted rows, so it cannot show one transaction waiting for another. A
 * race is played instead: `hold()` stops a transaction before its first
 * statement, the test commits the other side, then lets it go on. That covers
 * every order in which the two can commit. That Postgres keeps them in one of
 * these orders is up to the row locks, of which `locks` only records that they
 * were asked for, and in which order.
 */
export const probeDb = (memory: Facade & Pick<MemoryDb, "transaction">) => {
  const held: (HeldTransaction & { enter: () => Promise<void> })[] = [];
  const locks: [table: string, strength: string][] = [];
  const counts = {
    inserts: 0,
    /** Queries that took a second connection while a transaction held one. */
    outside: 0,
    queries: 0,
    transactions: 0,
  };
  let open = 0;

  const watch = <T extends Facade>(
    source: T,
    { outer = false }: { outer?: boolean } = {},
  ): Facade => {
    const count = () => {
      counts.queries += 1;
      if (outer && open > 0) counts.outside += 1;
    };
    const reading =
      (kind: "select" | "selectDistinct"): MemoryDb["select"] =>
      fields => {
        count();
        const query = source[kind](fields);
        const { from } = query;
        let name = "";
        query.from = (table: Table) => {
          name = getTableName(table);

          return from(table);
        };
        Object.assign(query, {
          for: (strength: string) => {
            locks.push([name, strength]);

            return query;
          },
        });

        return query;
      };

    return {
      delete: table => {
        count();

        return source.delete(table);
      },
      insert: table => {
        counts.inserts += 1;
        count();

        return source.insert(table);
      },
      select: reading("select"),
      selectDistinct: reading("selectDistinct"),
      update: table => {
        count();

        return source.update(table);
      },
    };
  };

  const db = {
    ...memory,
    ...watch(memory, { outer: true }),
    transaction: async <T>(run: (tx: unknown) => Promise<T>): Promise<T> => {
      counts.transactions += 1;
      await held.shift()?.enter();
      open += 1;
      try {
        return await memory.transaction(async tx => {
          const inner = tx as Facade;

          return await run({ ...inner, ...watch(inner) });
        });
      } finally {
        open -= 1;
      }
    },
  };

  return {
    counts,
    db,
    /** Stops the next transaction that is not held yet. */
    hold: (): HeldTransaction => {
      const reached = deferred();
      const go = deferred();
      held.push({
        enter: async () => {
          reached.resolve();
          await go.promise;
        },
        reached: reached.promise,
        release: go.resolve,
      });

      return { reached: reached.promise, release: go.resolve };
    },
    /** Whether a transaction is running, which no effect may happen in. */
    inTransaction: () => open > 0,
    locks,
  };
};
