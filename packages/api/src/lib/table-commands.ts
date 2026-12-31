import { is, SQL, sql } from "drizzle-orm";
import { z } from "zod";

import type { QueryContext } from "./query-resource";

import { identifier, rowsOf } from "./relational-helpers";

type Row = Record<string, unknown>;
type Field = "text" | "https" | readonly string[];

/** Declare a root insert or a write through a visible parent row. */
export interface TableCommand<User> {
  allow: (user: User) => boolean;
  fields: Record<string, Field>;
  /** Supply both the related table and its foreign key to require an id. */
  table?: string;
  parent?: string;
  /** Server-owned columns. These cannot overlap the submitted fields. */
  values?: (user: User) => Record<string, string | number | boolean>;
  /** Unique key including the parent and optionally other server columns. */
  conflict?: readonly string[];
}

const text = z
  .string()
  .trim()
  .min(1)
  .refine(value => !value.includes("\0"));
const https = text.pipe(z.url({ protocol: /^https$/ }));

function validator(field: Field) {
  if (field === "text") return text;
  if (field === "https") return https;
  const choices = field.map(label => label.toLowerCase());
  if (
    !choices.length ||
    choices.some(value => !value.trim()) ||
    new Set(choices).size !== choices.length
  ) {
    throw new TypeError("Expected distinct nonempty choices");
  }

  return z.enum(choices);
}

const csv = (items: SQL[]) => sql.join(items, sql`, `);
const columns = (names: readonly string[]) =>
  sql.join(names.map(identifier), sql`, `);

/** Spread into relation options to authorize writes in the transaction. */
export function tableCommands<User>(options: {
  table: string;
  where: (scope: { user: User }) => SQL;
  commands: Record<string, TableCommand<User>>;
}) {
  const table = identifier(options.table);
  const commands = Object.entries(options.commands).map(([name, command]) => {
    const { parent, fields, conflict } = command;
    const op = name.toLowerCase();
    const related = command.table !== undefined;
    if (!op.trim() || related !== (parent !== undefined)) {
      throw new TypeError("Invalid table command");
    }
    const target = identifier(command.table ?? options.table);
    if (parent !== undefined) identifier(parent);
    const shape: Record<string, z.ZodType> = {};
    for (const [key, field] of Object.entries(fields)) {
      identifier(key);
      if (["op", "id", "constructor", "prototype", parent].includes(key)) {
        throw new TypeError("Reserved command field");
      }
      shape[key] = validator(field);
    }
    let update = sql.empty();
    if (conflict) {
      const editable = Object.keys(fields).map(identifier);
      if (!parent || !conflict.includes(parent) || !editable.length) {
        throw new TypeError("Expected the parent in the conflict key");
      }
      const keys = columns(conflict);
      const set = editable.map(key => sql`${key} = excluded.${key}`);
      update = sql`on conflict (${keys}) do update set ${csv(set)}`;
    }
    if (parent) shape.id = z.int32();
    const schema = z.strictObject({ ...shape, op: z.literal(op) });

    return { ...command, name, op, schema, target, update };
  });
  const byOp = new Map(commands.map(cmd => [cmd.op, cmd]));
  if (byOp.size !== commands.length) {
    throw new TypeError("Declare distinct commands");
  }
  const [first, ...rest] = commands;
  if (!first) throw new TypeError("Expected at least one command");
  const input: z.ZodType<Row> = z.discriminatedUnion("op", [
    first.schema,
    ...rest.map(cmd => cmd.schema),
  ]);

  return {
    input,
    meta: ({ user }: { user: User }) => ({
      commands: commands
        .filter(cmd => Object.is(cmd.allow(user), true))
        .map(({ name, fields, parent }) => ({
          name,
          fields,
          row: Boolean(parent),
        })),
    }),
    change: async ({ db, user }: QueryContext & { user: User }, body: Row) => {
      const parsed = input.safeParse(body);
      if (!parsed.success) return false;
      const { op, id, ...fields } = parsed.data;
      const command = typeof op === "string" && byOp.get(op);
      if (!command || !Object.is(command.allow(user), true)) return false;

      const { parent, conflict, target, update } = command;
      const fixed = command.values?.(user) ?? {};
      const keys = [...Object.keys(fields), ...Object.keys(fixed)];
      const args = [...Object.values(fields), ...Object.values(fixed)].map(
        value => sql`${sql.param(value)}`,
      );
      let from = sql.empty();
      if (parent) {
        const policy = options.where({ user });
        if (!is(policy, SQL)) throw new TypeError("Expected a SQL predicate");
        keys.push(parent);
        args.push(sql`id`);
        from = sql`from ${table} where id = ${id} and (${policy})`;
      }
      if (!keys.length || new Set(keys).size !== keys.length) {
        throw new TypeError("Expected distinct command columns");
      }
      if (conflict?.some(k => k !== parent && !Object.hasOwn(fixed, k))) {
        throw new TypeError("Expected a server-owned conflict key");
      }
      const result = await db.execute(sql`
        insert into ${target} (${columns(keys)})
        select ${csv(args)} ${from} ${update}
        returning id
      `);

      return rowsOf(result).length > 0;
    },
  };
}
