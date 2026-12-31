import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { sql } from "drizzle-orm";
import { z } from "zod";

import type { QueryContext } from "./query-resource";
import type {
  ActionMap,
  FieldMap,
  Fields,
  RecordContract,
  RecordInput,
} from "./record-contract";

import { jsonResource } from "./json-resource";

type Document = Record<string, unknown>;
type Create<User, State, Actions extends ActionMap> = {
  [K in keyof Actions]?: readonly [
    (user: User) => boolean,
    (user: User, fields: Fields<Actions[K]>) => State | false | null,
  ];
};
type Change<User, State, Actions extends ActionMap> = {
  [K in keyof Actions]?: readonly [
    (user: User, state: Readonly<State>) => boolean,
    (
      user: User,
      state: Readonly<State>,
      fields: Fields<Actions[K]>,
    ) => Partial<State> | false | null,
  ];
};

export interface RecordOptions<
  User,
  State extends Document,
  Actions extends ActionMap,
> {
  table: string;
  key?: (state: Readonly<State>) => string;
  view: (user: User, state: Readonly<State>) => Document | false;
  create?: Create<User, State, Actions>;
  change?: Change<User, State, Actions>;
}

const stored = z.object({
  id: z.int().positive(),
  value: z.record(z.string(), z.unknown()),
  version: z.int().nonnegative(),
});

async function execute(
  db: QueryContext["db"],
  statement: SQL,
): Promise<unknown[]> {
  const result = await db.execute(statement);
  if (Array.isArray(result)) return result;
  if (
    result &&
    typeof result === "object" &&
    "rows" in result &&
    Array.isArray(result.rows)
  ) {
    return result.rows;
  }
  throw new TypeError("Expected PostgreSQL rows");
}

export interface RecordScope<User> extends QueryContext {
  db: QueryContext["db"] & {
    transaction: <T>(run: (tx: QueryContext["db"]) => Promise<T>) => Promise<T>;
  };
  user: User;
}

/** Bounded JSON documents with explicit projections and optimistic concurrency. */
export function recordOperations<
  User,
  State extends Document,
  F extends FieldMap,
  A extends ActionMap,
>(contract: RecordContract<F, A>, options: RecordOptions<User, State, A>) {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(options.table))
    throw new TypeError("Invalid table");
  const table = sql.identifier(options.table);
  const names = new Map(
    Object.keys(contract.actions).map(name => [name.toLowerCase(), name]),
  );
  const create: Create<User, State, A> = options.create ?? {};
  const change: Change<User, State, A> = options.change ?? {};
  for (const name of Object.keys(contract.actions)) {
    if (Object.hasOwn(create, name) === Object.hasOwn(change, name)) {
      throw new TypeError("Each action needs exactly one handler");
    }
  }
  const key = (state: State) => (options.key ? options.key(state) : null);

  return {
    read: async ({ db, user }: RecordScope<User>) => {
      const results = await execute(
        db,
        sql`select id, value, version from ${table} order by id limit 501`,
      );
      if (results.length > 500)
        throw new RangeError("Use paginated queries for more than 500 records");
      const rows: Document[] = [];
      for (const result of results) {
        const { id, value } = stored.parse(result);
        const state = value as State;
        const projection = options.view(user, state);
        if (!projection) continue;
        const allowed = Object.keys(contract.actions).filter(
          name =>
            Object.hasOwn(change, name) &&
            change[name]?.[0](user, state) === true,
        );
        rows.push({ ...projection, id, allowed });
      }
      const allowed = Object.keys(contract.actions).filter(
        name => Object.hasOwn(create, name) && create[name]?.[0](user) === true,
      );

      return contract.output.parseAsync({ rows, allowed });
    },
    write: async ({ db, user }: RecordScope<User>, input: RecordInput) => {
      const { id, op, ...fields } = input;
      const name = names.get(op);
      if (!name) return false;
      const insert = Object.hasOwn(create, name) ? create[name] : undefined;
      if (insert) {
        if (id !== undefined || !Object.is(insert[0](user), true)) return false;
        const state = insert[1](user, fields as Fields<A[string]>);
        if (!state) return false;

        const token = key(state);

        // A separate statement after the lock takes a fresh READ COMMITTED
        // snapshot. Concurrent creates cannot both claim the last free slot.
        return db.transaction(async tx => {
          await tx.execute(
            sql`lock table ${table} in share row exclusive mode`,
          );
          const inserted = await execute(
            tx,
            sql`
              insert into ${table} (value, token)
              select ${JSON.stringify(state)}::text::jsonb, ${token}::text
              where (select count(*) from ${table}) < 500
                and not exists (select 1 from ${table} where token = ${token}::text)
              on conflict (token) do nothing returning id`,
          );

          return inserted.length === 1;
        });
      }
      const action = Object.hasOwn(change, name) ? change[name] : undefined;
      if (!id || !action) return false;
      const [row] = await execute(
        db,
        sql`select id, value, version from ${table} where id = ${id}`,
      );
      if (!row) return false;
      const { value, version } = stored.parse(row);
      const state = value as State;
      if (
        !options.view(user, state) ||
        !Object.is(action[0](user, state), true)
      )
        return false;
      const originalKey = key(state);
      const patch = action[1](user, state, fields as Fields<A[string]>);
      if (patch === false) return false;
      const where = sql`where id = ${id} and version = ${version} returning id`;
      if (patch === null) {
        return (
          (await execute(db, sql`delete from ${table} ${where}`)).length === 1
        );
      }
      const next = { ...state, ...patch };
      if (options.key && key(next) !== originalKey) return false;
      const updated = await execute(
        db,
        sql`
        update ${table} set value = ${JSON.stringify(next)}::text::jsonb, version = version + 1
        ${where}`,
      );

      return updated.length === 1;
    },
  };
}

export function bindRecords<User>(
  actor: (
    c: Context,
  ) => RecordScope<User> | null | Promise<RecordScope<User> | null>,
) {
  return function records<
    State extends Document,
    F extends FieldMap,
    A extends ActionMap,
  >(contract: RecordContract<F, A>, options: RecordOptions<User, State, A>) {
    return jsonResource({
      actor,
      input: contract.input,
      ...recordOperations(contract, options),
    });
  };
}
