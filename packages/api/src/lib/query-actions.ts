import type { Context } from "hono";

import { is, SQL, sql } from "drizzle-orm";
import { z } from "zod";

import type { ActionMap, RecordInput } from "./record-contract";
import type { RecordScope } from "./record-store";

import { jsonResource } from "./json-resource";
import { recordContract } from "./record-contract";
import { rowsOf } from "./relational-helpers";

type Row = Record<string, unknown> & { id: number };
type Command<User, Target extends unknown[]> = readonly [
  fields: ActionMap[string],
  allow: (user: User, ...target: Target) => boolean,
  statement: (user: User, input: RecordInput) => SQL | false,
];

/** The list is the complete public projection and bounds the rows available to change. */
export interface QueryActions<User> {
  list: (user: User) => SQL;
  create?: Record<string, Command<User, []>>;
  change?: Record<string, Command<User, [Row]>>;
}

const id = z.int32().positive();
const output = z.object({
  rows: z.array(z.looseObject({ id, allowed: z.array(z.string()) })),
  allowed: z.array(z.string()),
  actions: z.record(
    z.string(),
    z.record(z.string(), z.enum(["text", "int", "count", "instant", "flag"])),
  ),
});

function statement(value: SQL) {
  if (!is(value, SQL) || !value.queryChunks.length)
    throw new TypeError("Expected a SQL statement");

  return value;
}

function isConflict(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const fault = "cause" in error && error.cause ? error.cause : error;

  return (
    typeof fault === "object" &&
    "code" in fault &&
    (fault.code === "23505" || fault.code === "40001")
  );
}

/** Derive validation and controls once. All policy checks run again inside POST. */
export function actionOperations<User>({
  list,
  create = {},
  change = {},
}: QueryActions<User>) {
  const root = Object.entries(create);
  const items = Object.entries(change);
  const definitions = [...root, ...items];
  const actions = Object.fromEntries(
    definitions.map(([name, [fields]]) => [name, fields]),
  );
  if (Object.keys(actions).length !== definitions.length)
    throw new TypeError("Duplicate command");
  const { input } = recordContract({}, actions);
  const names = new Map(
    definitions.map(([name]) => [name.toLowerCase(), name]),
  );
  const select = (user: User) =>
    sql`select * from (${statement(list(user))}) as visible limit 100`;

  return {
    contract: { input, output },
    read: async ({ db, user }: RecordScope<User>) => {
      const result = rowsOf(await db.execute(select(user)));
      const allowed = root
        .filter(([, entry]) => Object.is(entry[1](user), true))
        .map(([name]) => name);
      const rows = result.map(row => {
        const target = { ...row, id: id.parse(row.id) };
        const enabled = items
          .filter(([, entry]) => Object.is(entry[1](user, target), true))
          .map(([name]) => name);

        return { ...target, allowed: enabled };
      });
      const visible = new Set([
        ...allowed,
        ...rows.flatMap(row => row.allowed),
      ]);

      return output.parse({
        rows,
        allowed,
        actions: Object.fromEntries(
          Object.entries(actions).filter(([name]) => visible.has(name)),
        ),
      });
    },
    write: async ({ db, user }: RecordScope<User>, payload: RecordInput) => {
      const parsed = input.safeParse(payload);
      if (!parsed.success) return false;
      const data = parsed.data;
      const name = names.get(data.op);
      if (!name) return false;
      const insert = Object.hasOwn(create, name) ? create[name] : undefined;
      const edit = Object.hasOwn(change, name) ? change[name] : undefined;
      if (
        insert ? data.id !== undefined : !edit || !id.safeParse(data.id).success
      )
        return false;
      const denied = new Error("Rejected command");
      try {
        return await db.transaction(async tx => {
          let query: SQL | false;
          if (insert) {
            if (!Object.is(insert[1](user), true)) throw denied;
            query = insert[2](user, data);
          } else {
            if (!edit || !data.id) throw denied;
            await tx.execute(sql`set transaction isolation level serializable`);
            const [row] = rowsOf(
              await tx.execute(sql`
              select * from (${select(user)}) as scope where id = ${data.id}
            `),
            );
            if (
              !row ||
              row.id !== data.id ||
              !Object.is(edit[1](user, { ...row, id: data.id }), true)
            )
              throw denied;
            query = edit[2](user, data);
          }
          if (!query || rowsOf(await tx.execute(statement(query))).length !== 1)
            throw denied;

          return true;
        });
      } catch (error) {
        if (error === denied || isConflict(error)) return false;
        throw error;
      }
    },
  };
}

/** For hosts that already verify sessions and protect write requests. */
export function bindActions<User>(
  resolve: (
    c: Context,
  ) => RecordScope<User> | null | Promise<RecordScope<User> | null>,
) {
  return (options: QueryActions<User>) => {
    const { contract, read, write } = actionOperations(options);

    return jsonResource({ actor: resolve, input: contract.input, read, write });
  };
}
