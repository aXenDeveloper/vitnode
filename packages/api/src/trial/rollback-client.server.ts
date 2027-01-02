import { AsyncLocalStorage } from "node:async_hooks";

/** What a query resolves with: rows by name, as arrays, or undecoded. */
export type RowMode = "objects" | "raw" | "values";

export interface Statement {
  mode: RowMode;
  params: readonly unknown[];
  prepare: boolean;
  text: string;
}

/** Runs one statement on the connection that holds the transaction. */
export type RunStatement = (statement: Statement) => Promise<unknown>;

/** A query that starts when it is awaited, like the driver's own. */
export interface PendingQuery extends PromiseLike<unknown> {
  raw: () => Promise<unknown>;
  values: () => Promise<unknown>;
}

/** The part of a `postgres.js` client that Drizzle uses. */
export interface RollbackClient {
  begin: <Result>(
    run: (client: RollbackClient) => Promise<Result>,
  ) => Promise<Result>;
  savepoint: RollbackClient["begin"];
  unsafe: (
    text: string,
    params?: readonly unknown[],
    options?: { prepare?: boolean },
  ) => PendingQuery;
}

/**
 * One transaction, or a savepoint standing in for one. What runs in it runs one
 * after another: a second savepoint may not open while the first is used.
 */
class Scope {
  constructor(parent: null | Scope) {
    this.parent = parent;
  }
  open = true;
  readonly parent: null | Scope;
  private last: Promise<unknown> = Promise.resolve();

  async next<Result>(work: () => Promise<Result>): Promise<Result> {
    const result = this.last.then(work);
    this.last = result.catch(() => undefined);

    return await result;
  }

  async idle(): Promise<void> {
    await this.last;
  }
}

/**
 * `now()` is when the transaction started. Here one transaction spans every
 * request, so a post published by the second one would still be in the future.
 */
const atStatementTime = (text: string): string =>
  text.replaceAll(/\bnow\(\)/gi, "statement_timestamp()");

/** Would end the one transaction everything depends on. */
const ENDS_TRANSACTION =
  /(?:^|;)\s*(?:abort|begin|commit|end|prepare\s+transaction|rollback|start\s+transaction)\b/i;

/**
 * A client whose transactions are savepoints of one that is already open, on
 * one connection. A failed query outside a transaction undoes only itself, as
 * it would on a connection of its own.
 */
export const createRollbackClient = (
  run: RunStatement,
  base: object = {},
): RollbackClient => {
  const root = new Scope(null);
  const current = new AsyncLocalStorage<Scope>();
  let savepoints = 0;

  /** The innermost open transaction the calling code runs in. */
  const innermost = (): Scope => {
    let scope = current.getStore() ?? root;
    while (!scope.open && scope.parent) scope = scope.parent;

    return scope;
  };
  const command = async (text: string) =>
    run({ mode: "objects", params: [], prepare: false, text });

  const isolated = async <Result>(
    work: (undo: string) => Promise<Result>,
  ): Promise<Result> => {
    savepoints += 1;
    const name = `trial_${String(savepoints)}`;
    await command(`savepoint ${name}`);
    try {
      const result = await work(name);
      await command(`release savepoint ${name}`);

      return result;
    } catch (error) {
      await command(`rollback to savepoint ${name}`);
      throw error;
    }
  };

  const begin: RollbackClient["begin"] = async work => {
    const parent = innermost();

    return parent.next(async () =>
      isolated(async () => {
        const scope = new Scope(parent);
        try {
          return await current.run(scope, async () => work(clientOf(scope)));
        } finally {
          scope.open = false;
          await scope.idle();
        }
      }),
    );
  };

  const clientOf = (own: Scope): RollbackClient => ({
    ...base,
    begin,
    savepoint: begin,
    unsafe: (text, params = [], { prepare = false } = {}) => {
      const start = async (mode: RowMode) => {
        if (ENDS_TRANSACTION.test(text)) {
          throw new Error(
            "Use db.transaction() instead of transaction commands in SQL.",
          );
        }
        const scope = innermost();
        const query = async () =>
          run({ mode, params, prepare, text: atStatementTime(text) });

        // In its own transaction a failed query ends the transaction.
        return scope.next(async () =>
          scope === own && scope !== root ? query() : isolated(query),
        );
      };

      return {
        raw: async () => start("raw"),
        // Drizzle awaits it, so it has to be one of these.
        // oxlint-disable-next-line unicorn/no-thenable
        then: async (resolve, reject) => start("objects").then(resolve, reject),
        values: async () => start("values"),
      };
    },
  });

  return clientOf(root);
};
