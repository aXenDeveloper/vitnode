import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { sql } from "drizzle-orm";

import type { ResourceContract } from "./resource-contract";

import { jsonResource } from "./json-resource";

type MaybeAsync<T> = T | Promise<T>;

interface QueryContext {
  db: { execute: (statement: SQL) => PromiseLike<unknown> };
}

interface Queries<Scope, Input, Data, Payload> {
  contract: ResourceContract<Input, Data, Payload>;
  select: (scope: Scope) => MaybeAsync<SQL>;
  meta?: (scope: Scope) => MaybeAsync<unknown>;
  change: (scope: Scope, input: Input) => MaybeAsync<false | SQL>;
}

const rowsOf = (result: unknown): unknown[] => {
  if (Array.isArray(result)) return result;
  if (
    result &&
    typeof result === "object" &&
    "rows" in result &&
    Array.isArray(result.rows)
  ) {
    return result.rows;
  }
  throw new TypeError("Expected rows from the database driver");
};

/** Bind trusted request services once. Each read and write resolves them anew. */
export function bindQueries<Scope extends QueryContext>(
  resolve: (c: Context) => MaybeAsync<Scope | null>,
) {
  return function queryResource<Input, Data, Payload>(
    options: Queries<Scope, Input, Data, Payload>,
  ) {
    return jsonResource({
      actor: resolve,
      input: options.contract.input,
      read: async scope => {
        const statement = await options.select(scope);
        const rows = rowsOf(await scope.db.execute(statement));
        const meta = await options.meta?.(scope);

        return options.contract.output.parseAsync({ rows, meta });
      },
      write: async (scope, input) => {
        const statement = await options.change(scope, input);
        if (!statement) return false;

        // A guarded mutation must return a row to count as successful.
        // PostgreSQL rejects a missing RETURNING clause before executing the CTE.
        const checked = sql`with changed as (${statement}) select 1 from changed limit 1`;

        return rowsOf(await scope.db.execute(checked)).length > 0;
      },
    });
  };
}
