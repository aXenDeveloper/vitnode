import type { SQL } from "drizzle-orm";

import type { RelatedField } from "./related-fields";
import type { SchemaOptions } from "./relational-schema";
import type { TableCommand } from "./table-commands";

import { identifier } from "./relational-helpers";
import { tableRelations } from "./table-relations";

interface Insert {
  fields: TableCommand<unknown>["fields"];
  /** Omit for the single root command. */
  table?: string;
  list?: Record<string, string>;
  count?: Record<string, readonly [string, string]>;
  conflict?: readonly string[];
}

/** One text actor column and one insert command per table. */
export interface TableDefinition {
  table: string;
  columns: readonly string[];
  actor: string;
  parent: string;
  commands: Record<string, Insert>;
}

/** All access decisions belong to the plugin, including child visibility. */
export interface TableAccess<User> {
  actor: (user: User) => string;
  where: (scope: { user: User; table: string }) => SQL;
  allow: Record<string, (user: User) => boolean>;
}

/** Derive storage from the same fields that validate incoming writes. */
export function tableSchema(def: TableDefinition): SchemaOptions {
  const { table, actor, parent } = def;
  const tables: SchemaOptions["tables"] = {};
  const unique: NonNullable<SchemaOptions["unique"]> = {};
  const aliases = new Set(def.columns);
  if (!actor || !parent || actor === parent || !aliases.has("id")) {
    throw new TypeError("Expected distinct keys and a public id");
  }
  identifier(actor);
  identifier(parent);
  for (const [command, cmd] of Object.entries(def.commands)) {
    identifier(command);
    const target = cmd.table ?? table;
    identifier(target);
    if (
      Object.hasOwn(tables, target) ||
      (target === table && cmd.table !== undefined)
    ) {
      throw new TypeError("Expected one insert per table");
    }
    const columns: SchemaOptions["tables"][string] = { [actor]: "text" };
    if (cmd.table !== undefined) columns[parent] = `ref:${table}`;
    else if (cmd.list || cmd.count || cmd.conflict) {
      throw new TypeError("Expected a child table");
    }
    for (const key of Object.keys(cmd.fields)) {
      identifier(key);
      if (Object.hasOwn(columns, key))
        throw new TypeError("Server-owned field");
      columns[key] = "text";
    }
    for (const [name, key] of [
      ...Object.entries(cmd.list ?? {}),
      ...Object.entries(cmd.count ?? {}).map(
        ([alias, [field]]) => [alias, field] as const,
      ),
    ]) {
      identifier(name);
      if (aliases.has(name) || !Object.hasOwn(columns, key)) {
        throw new TypeError("Invalid related projection");
      }
      aliases.add(name);
    }
    if (cmd.conflict) {
      if (
        cmd.conflict.length !== 2 ||
        !cmd.conflict.includes(actor) ||
        !cmd.conflict.includes(parent)
      ) {
        throw new TypeError("Expected a server-owned conflict key");
      }
      unique[target] = [cmd.conflict];
    }
    tables[target] = columns;
  }
  if (
    !Object.hasOwn(tables, table) ||
    def.columns.some(key => key !== "id" && !Object.hasOwn(tables[table], key))
  ) {
    throw new TypeError("Expected a root insert and valid public columns");
  }

  return { tables, unique };
}

export function definedRelations<User>(
  def: TableDefinition,
  access: TableAccess<User>,
) {
  tableSchema(def);
  const { table, columns, parent } = def;
  const related: Record<string, RelatedField<User>> = {};
  const commands: Record<string, TableCommand<User>> = {};
  const predicate =
    (name: string) =>
    ({ user }: { user: User }) =>
      access.where({ user, table: name });
  const values = (user: User) => ({ [def.actor]: access.actor(user) });
  for (const [name, cmd] of Object.entries(def.commands)) {
    if (
      !Object.hasOwn(access.allow, name) ||
      typeof access.allow[name] !== "function"
    ) {
      throw new TypeError("Missing insert policy");
    }
    const base = { fields: cmd.fields, values, allow: access.allow[name] };
    if (cmd.table === undefined) {
      commands[name] = base;
      continue;
    }
    const source = { table: cmd.table, parent };
    commands[name] = { ...base, ...source, conflict: cmd.conflict };
    const where = predicate(cmd.table);
    for (const [alias, list] of Object.entries(cmd.list ?? {})) {
      related[alias] = { ...source, where, list };
    }
    for (const [alias, count] of Object.entries(cmd.count ?? {})) {
      related[alias] = { ...source, where, count };
    }
  }

  return tableRelations({
    table,
    columns,
    where: predicate(table),
    related,
    commands,
  });
}
