import type { Context } from "hono";

import { is, SQL, sql } from "drizzle-orm";
import { z } from "zod";

import type { ActionMap, RecordInput } from "./record-contract";
import type { RecordScope } from "./record-store";

import { jsonResource } from "./json-resource";
import { recordContract } from "./record-contract";
import { identifier, rowsOf } from "./relational-helpers";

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

type Values = Record<string, string | number | boolean | null>;
type Extra<User> = (user: User, input: RecordInput) => Values | false;

/** Bind only declared inputs and distinct server-owned columns. */
function mutation<User>(
  table: string,
  fields: ActionMap[string],
  extra?: Extra<User>,
  parentKey?: string,
) {
  const target = identifier(table);
  const keys = Object.keys(fields);
  const names = keys.map(identifier);

  return (user: User, input: RecordInput) => {
    const fixed = extra ? extra(user, input) : {};
    if (fixed === false) return false;
    if (!fixed || typeof fixed !== "object" || Array.isArray(fixed))
      throw new TypeError("Expected server values");
    const more = Object.keys(fixed);
    if (
      more.some(
        key =>
          key === "id" ||
          key === "op" ||
          key === parentKey ||
          Object.hasOwn(fields, key),
      )
    ) {
      throw new TypeError("Conflicting server column");
    }
    const columns = [...names, ...more.map(identifier)];
    if (!columns.length && !parentKey)
      throw new TypeError("Expected at least one column");
    const values = [
      ...keys.map(key => input[key]),
      ...more.map(key => fixed[key]),
    ].map(value => {
      if (
        value !== null &&
        typeof value !== "string" &&
        typeof value !== "number" &&
        typeof value !== "boolean"
      )
        throw new TypeError("Expected a scalar value");

      return sql`${sql.param(value)}`;
    });

    return { target, columns, values };
  };
}

const csv = (values: SQL[]) => sql.join(values, sql`, `);

/** Insert all validated fields. Optional extra columns are computed on the server. */
export function insert<User>(
  table: string,
  fields: ActionMap[string],
  allow: (user: User) => boolean,
  extra?: Extra<User>,
): Command<User, []> {
  const build = mutation(table, fields, extra);

  return [
    fields,
    allow,
    (user, input) => {
      const entry = build(user, input);
      if (!entry || input.id !== undefined) return false;

      return sql`insert into ${entry.target} (${sql.join(entry.columns, sql`, `)}) values (${csv(entry.values)}) returning id`;
    },
  ];
}

/** Update only a visible, authorized row in the same table as the list IDs. */
export function update<User>(
  table: string,
  fields: ActionMap[string],
  allow: (user: User, row: Row) => boolean,
  extra?: Extra<User>,
): Command<User, [Row]> {
  const build = mutation(table, fields, extra);

  return [
    fields,
    allow,
    (user, input) => {
      const entry = build(user, input);
      if (!entry || !input.id) return false;
      const assignments = entry.columns.map(
        (column, i) => sql`${column} = ${entry.values[i]}`,
      );

      return sql`update ${entry.target} set ${csv(assignments)} where id = ${input.id} returning id`;
    },
  ];
}

type Guard<User> = (user: User, row: Row) => boolean;
type Fragment<User> = (user: User) => SQL;
type Change<User> = Command<User, [Row]>;
type Assignment<User> = readonly [Fragment<User>, Fragment<User>];

function bound(value: number) {
  if (!Number.isInteger(value) || value < 1 || value > 100)
    throw new RangeError("Expected a limit between 1 and 100");

  return value;
}

function tableTools<User>(name: string) {
  const parent = identifier(name);
  const modify = (
    user: User,
    id: number,
    set: Fragment<User>,
    when?: Fragment<User>,
  ) => sql`update ${parent} set ${statement(set(user))}
    where id = ${id} ${when ? sql`and (${statement(when(user))})` : sql.empty()}
    returning id`;

  return {
    patch(
      allow: Guard<User>,
      set: Fragment<User>,
      when?: Fragment<User>,
    ): Change<User> {
      return [
        {},
        allow,
        (user, input) => (input.id ? modify(user, input.id, set, when) : false),
      ];
    },
    link(table: string, key: string) {
      const child = identifier(table);
      const fk = identifier(key);
      if (key === "id" || key === "op")
        throw new TypeError("Invalid relation key");
      const source = (
        filter?: SQL,
      ) => sql`from ${child} as c where c.${fk} = p.id
        ${filter === undefined ? sql.empty() : sql`and (${statement(filter)})`}`;

      return {
        count: (filter?: SQL) => sql`(select count(*)::int ${source(filter)})`,
        exists: (filter?: SQL) => sql`exists(select 1 ${source(filter)})`,
        latest: (column: string, limit: number, filter?: SQL) =>
          sql`array(select c.${identifier(column)} ${source(filter)} order by c.id desc limit ${bound(limit)})`,
        append(
          fields: ActionMap[string],
          allow: Guard<User>,
          extra?: Extra<User>,
          updateParent?: Assignment<User>,
        ): Change<User> {
          if (Object.hasOwn(fields, key))
            throw new TypeError("Parent key is server-owned");
          const build = mutation<User>(table, fields, extra, key);

          return [
            fields,
            allow,
            (user, input) => {
              if (!input.id) return false;
              const data = build(user, input);
              if (!data) return false;
              const scope = updateParent
                ? modify(user, input.id, updateParent[0], updateParent[1])
                : sql`select id from ${parent} where id = ${input.id} for update`;
              const columns = sql.join([fk, ...data.columns], sql`, `);
              const values = csv([sql`id`, ...data.values]);

              return sql`with target_parent as (${scope})
                insert into ${child} (${columns}) select ${values} from target_parent returning ${fk}`;
            },
          ];
        },
        remove(allow: Guard<User>, when: Fragment<User>): Change<User> {
          return [
            {},
            allow,
            (user, input) =>
              input.id
                ? sql`delete from ${child} where ${fk} = ${input.id} and (${statement(when(user))}) returning ${fk}`
                : false,
          ];
        },
        updateFirst(
          allow: Guard<User>,
          orderBy: string,
          set: Fragment<User>,
          when: Fragment<User>,
        ): Change<User> {
          const order = identifier(orderBy);

          return [
            {},
            allow,
            (user, input) =>
              input.id
                ? sql`update ${child} set ${statement(set(user))}
                  where (tableoid, ctid) in (
                    select tableoid, ctid from ${child}
                    where ${fk} = ${input.id} and (${statement(when(user))})
                    order by ${order} limit 1 for update
                  ) returning ${fk}`
                : false,
          ];
        },
      };
    },
  };
}

interface TableOptions<User> {
  select: Fragment<User>;
  join?: Fragment<User>;
  where?: Fragment<User>;
  limit?: number;
  create?: Record<
    string,
    readonly [
      fields: ActionMap[string],
      allow: (user: User) => boolean,
      extra?: Extra<User>,
    ]
  >;
  change?: QueryActions<User>["change"];
}

type DefineTable<User> = (
  tools: ReturnType<typeof tableTools<User>>,
) => TableOptions<User>;

/** Project public columns and bind commands to the same parent table. */
export function tableActions<User>(
  name: string,
  define: DefineTable<User>,
): QueryActions<User> {
  const table = identifier(name);
  const {
    select,
    join,
    where,
    limit = 20,
    create = {},
    change,
  } = define(tableTools<User>(name));
  const size = bound(limit);

  return {
    list: user => sql`select p.id, ${statement(select(user))} from ${table} as p
      ${join ? statement(join(user)) : sql.empty()}
      ${where ? sql`where (${statement(where(user))})` : sql.empty()}
      order by p.id desc limit ${size}`,
    create: Object.fromEntries(
      Object.entries(create).map(([key, args]) => [
        key,
        insert<User>(name, ...args),
      ]),
    ),
    change,
  };
}

export function bindTableActions<User>(
  resolve: Parameters<typeof bindActions<User>>[0],
) {
  const actions = bindActions(resolve);

  return (name: string, define: DefineTable<User>) =>
    actions(tableActions(name, define));
}
