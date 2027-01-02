type Field = "boolean" | "integer" | "text" | `ref:${string}`;
type Keys = Record<string, readonly (readonly string[])[]>;

export interface SchemaOptions {
  /** Ordered filter and sort columns per table. The final tie-breaker is id. */
  indexes?: Keys;
  /** Join table names mapped to their left and right tables. */
  many?: Record<string, readonly [string, string]>;
  /** Required columns. Each table gets its own serial primary key. */
  tables: Record<string, Record<string, Field>>;
  /** Column groups that must be unique within each table. */
  unique?: Keys;
}

const reserved = [
  "id",
  "prototype",
  "ctid",
  "tableoid",
  "xmin",
  "xmax",
  "cmin",
  "cmax",
];

function isList(value: unknown): boolean {
  return Array.isArray(value);
}

function identifier(name: string) {
  if (
    !/^[a-zA-Z][a-zA-Z0-9_]{0,62}$/.test(name) ||
    Object.hasOwn(Object.prototype, name)
  ) {
    throw new TypeError(`Invalid PostgreSQL identifier: ${name}`);
  }

  return `"${name}"`;
}

/**
 * Generate an initial PostgreSQL migration and a standalone Drizzle module.
 * No database access or file writes. Only join rows cascade on deletion.
 * @throws TypeError for invalid names, fields, references or index definitions.
 * @example relationalSchema({ tables: { items: { title: "text" } } })
 */
export function relationalSchema({
  indexes = {},
  many = {},
  tables,
  unique = {},
}: SchemaOptions) {
  const objects = new Set<string>();
  const ddl: string[] = [];
  // Add constraints after all tables so forward references work.
  const constraints: string[] = [];
  const source = ['import * as pg from "drizzle-orm/pg-core";'];

  function reserve(name: string) {
    if (objects.has(name)) throw new TypeError(`Duplicate name: ${name}`);
    objects.add(name);

    return identifier(name);
  }

  function requireTable(name: string) {
    if (typeof name !== "string" || !Object.hasOwn(tables, name)) {
      throw new TypeError(`Unknown table: ${name}`);
    }
  }

  function emit(name: string, fields: Record<string, Field>, join: boolean) {
    const table = reserve(name);
    const columns: string[] = [];
    const builders: string[] = [];
    const extra: string[] = [];
    const keys = new Set<string>();

    function addIndex(group: readonly string[], distinct = false) {
      if (
        !isList(group) ||
        !group.length ||
        new Set(group).size !== group.length ||
        group.some(
          key => typeof key !== "string" || !Object.hasOwn(fields, key),
        )
      ) {
        throw new TypeError(`Invalid index on ${name}`);
      }
      // The leading FK also supports lookups without an ORDER BY.
      const parts = distinct || join ? group : [...group, "id"];
      if (parts.length > 32) throw new TypeError("Too many index columns");
      const signature = `${distinct}:${parts.join(",")}`;
      if (keys.has(signature)) return;
      keys.add(signature);
      const suffix = distinct ? "uidx" : "idx";
      const index = reserve(`${name}_${parts.join("_")}_${suffix}`);
      const targets = parts.map(key => `t.${key}`).join(", ");
      const kind = distinct ? "uniqueIndex" : "index";
      extra.push(`pg.${kind}(${index}).on(${targets})`);
      const names = parts.map(identifier).join(", ");
      constraints.push(
        `CREATE ${distinct ? "UNIQUE " : ""}INDEX ${index} ON ${table} (${names});`,
      );
    }

    reserve(`${name}_pkey`);
    if (!join) {
      reserve(`${name}_id_seq`);
      columns.push('"id" serial PRIMARY KEY');
      builders.push('id: pg.serial("id").primaryKey()');
    }
    for (const [field, type] of Object.entries(fields)) {
      const column = identifier(field);
      if (reserved.includes(field)) throw new TypeError(`Reserved: ${field}`);
      const ref = type.startsWith("ref:");
      const kind = ref ? "integer" : type;
      if (!["text", "integer", "boolean"].includes(kind)) {
        throw new TypeError(`Unknown field type: ${type}`);
      }
      columns.push(`${column} ${kind} NOT NULL`);
      let builder = `${field}: pg.${kind}(${column}).notNull()`;
      if (ref) {
        const parent = type.slice(4);
        requireTable(parent);
        const fk = reserve(`${name}_${field}_${parent}_id_fk`);
        const cascade = join ? " ON DELETE CASCADE" : "";
        constraints.push(
          `ALTER TABLE ${table} ADD CONSTRAINT ${fk} FOREIGN KEY (${column}) REFERENCES ${identifier(parent)} ("id")${cascade};`,
        );
        const action = join ? ', { onDelete: "cascade" }' : "";
        const target = `(): pg.AnyPgColumn => ${parent}Table.id`;
        builder += `.references(${target}${action})`;
        if (!join) addIndex([field]);
      }
      builders.push(builder);
    }

    if (join) {
      columns.push('PRIMARY KEY ("left_id", "right_id")');
      extra.push(
        `pg.primaryKey({ name: "${name}_pkey", columns: [t.left_id, t.right_id] })`,
      );
      addIndex(["right_id", "left_id"]);
    } else {
      for (const group of indexes[name] ?? []) addIndex(group);
      for (const group of unique[name] ?? []) addIndex(group, true);
    }
    ddl.push(`CREATE TABLE ${table} (\n  ${columns.join(",\n  ")}\n);`);
    const config = extra.length ? `, t => [\n  ${extra.join(",\n  ")}\n]` : "";
    source.push(
      `export const ${name}Table = pg.pgTable(${table}, {\n  ${builders.join(",\n  ")}\n}${config});`,
    );
  }

  if (!Object.keys(tables).length) throw new TypeError("Expected a table");
  for (const name of Object.keys(indexes)) requireTable(name);
  for (const name of Object.keys(unique)) requireTable(name);
  for (const [name, fields] of Object.entries(tables)) {
    emit(name, fields, false);
  }
  for (const [name, pair] of Object.entries(many)) {
    if (!isList(pair) || pair.length !== 2) {
      throw new TypeError(`Expected two tables for ${name}`);
    }
    const [left, right] = pair;
    requireTable(left);
    requireTable(right);
    emit(name, { left_id: `ref:${left}`, right_id: `ref:${right}` }, true);
  }

  return {
    source: `${source.join("\n\n")}\n`,
    sql: `${[...ddl, ...constraints].join("\n")}\n`,
  };
}
