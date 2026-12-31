import type { ActionMap } from "./record-contract";

import { tableActions } from "./query-actions";
import { identifier } from "./relational-helpers";

type Fields = ActionMap[string];
type Kind = Fields[string];
type Define<User> = Parameters<typeof tableActions<User>>[1];
type Options<User> = ReturnType<Define<User>>;
type Tools<User> = Parameters<Define<User>>[0];
type Relation<User> = ReturnType<Tools<User>["link"]>;
type WithNames<T> = T extends readonly [unknown, ...infer Rest]
  ? [names: string, ...Rest]
  : never;
type Create<User> = NonNullable<Options<User>["create"]>[string];

interface ModelOptions<User> extends Omit<Options<User>, "create"> {
  columns?: string;
  unique?: string;
  create?: Record<string, WithNames<Create<User>>>;
}

interface ModelTools<User> {
  patch: Tools<User>["patch"];
  link: (
    name: string,
    key: string,
    columns: string,
    primary?: string,
  ) => Omit<Relation<User>, "append"> & {
    append: (
      ...args: WithNames<Parameters<Relation<User>["append"]>>
    ) => ReturnType<Relation<User>["append"]>;
  };
}

const storage = {
  text: "text",
  int: "integer",
  count: "integer",
  flag: "boolean",
  instant: "timestamptz",
} satisfies Record<Kind, string>;
const reserved = new Set([
  "id",
  "op",
  "allowed",
  "prototype",
  "ctid",
  "tableoid",
  "xmin",
  "xmax",
  "cmin",
  "cmax",
]);

function quote(name: string) {
  identifier(name);
  if (reserved.has(name) || Object.hasOwn(Object.prototype, name)) {
    throw new TypeError("Reserved model name");
  }

  return `"${name}"`;
}

function words(value: string) {
  if (typeof value !== "string") throw new TypeError("Expected column names");

  return value.trim() ? value.trim().split(/\s+/) : [];
}

function columns(spec: string) {
  const fields: Fields = {};
  const nullable = new Set<string>();
  for (const token of words(spec)) {
    const optional = token.endsWith("?");
    const [name, type = "text", ...rest] = (
      optional ? token.slice(0, -1) : token
    ).split(":");
    quote(name);
    if (
      rest.length ||
      !Object.hasOwn(storage, type) ||
      Object.hasOwn(fields, name)
    ) {
      throw new TypeError("Duplicate or unknown model column");
    }
    fields[name] = type as Kind;
    if (optional) nullable.add(name);
  }

  return { fields, nullable };
}

type Columns = ReturnType<typeof columns>;

function subset(schema: Columns, names: string) {
  const inputs: Fields = {};
  for (const key of words(names)) {
    if (
      !Object.hasOwn(schema.fields, key) ||
      Object.hasOwn(inputs, key) ||
      schema.nullable.has(key)
    ) {
      throw new TypeError("Expected distinct required model columns");
    }
    inputs[key] = schema.fields[key];
  }

  return inputs;
}

function definitions({ fields, nullable }: Columns) {
  return Object.entries(fields).map(([name, kind]) => {
    const required = nullable.has(name) ? "" : " NOT NULL";
    const fallback = kind === "flag" && required ? " DEFAULT false" : "";

    return `${quote(name)} ${storage[kind]}${required}${fallback}`;
  });
}

function keyList(schema: Columns, names: string) {
  const keys = Object.keys(subset(schema, names));
  if (!keys.length) throw new TypeError("Expected a non-empty key");

  return keys.map(quote).join(", ");
}

/** Compile a trusted plugin definition. Migrations are returned, never applied. */
export function actionModel<User>(
  name: string,
  define: (tools: ModelTools<User>) => ModelOptions<User>,
) {
  const parent = quote(name);
  const tables = new Set([name]);
  const migration: string[] = [];
  const actions = tableActions<User>(name, tools => {
    const {
      columns: extra = "",
      unique,
      create = {},
      ...options
    } = define({
      patch: tools.patch,
      link(table, key, spec, primary) {
        const child = quote(table);
        const fk = quote(key);
        const schema = columns(spec);
        if (tables.has(table) || Object.hasOwn(schema.fields, key)) {
          throw new TypeError("Duplicate table or parent column");
        }
        tables.add(table);
        const parts = [
          `${fk} integer NOT NULL REFERENCES ${parent} ("id")`,
          ...definitions(schema),
        ];
        if (primary === undefined) {
          parts.unshift('"id" serial PRIMARY KEY');
        } else {
          parts.push(`PRIMARY KEY (${fk}, ${keyList(schema, primary)})`);
        }
        migration.push(`CREATE TABLE ${child} (${parts.join(", ")});`);
        if (primary === undefined) {
          migration.push(`CREATE INDEX ON ${child} (${fk}, "id");`);
        }
        const relation = tools.link(table, key);

        return {
          ...relation,
          latest(column, limit, filter) {
            if (
              primary !== undefined ||
              !Object.hasOwn(schema.fields, column)
            ) {
              throw new TypeError(
                "Expected a declared column and serial child ID",
              );
            }

            return relation.latest(column, limit, filter);
          },
          append(names, ...args) {
            return relation.append(subset(schema, names), ...args);
          },
        };
      },
    });
    const schema = columns(extra);
    const owned = new Set(Object.keys(schema.fields));
    const commands: NonNullable<Options<User>["create"]> = {};
    for (const [command, [spec, allow, extras]] of Object.entries(create)) {
      quote(command);
      const input = columns(spec);
      if (input.nullable.size) throw new TypeError("Inputs must be required");
      for (const [column, kind] of Object.entries(input.fields)) {
        if (
          owned.has(column) ||
          (Object.hasOwn(schema.fields, column) &&
            schema.fields[column] !== kind)
        ) {
          throw new TypeError("Conflicting input column");
        }
        schema.fields[column] = kind;
      }
      commands[command] = [input.fields, allow, extras];
    }
    const parts = ['"id" serial PRIMARY KEY', ...definitions(schema)];
    if (unique !== undefined) parts.push(`UNIQUE (${keyList(schema, unique)})`);
    migration.unshift(`CREATE TABLE ${parent} (${parts.join(", ")});`);

    return { ...options, create: commands };
  });

  return { actions, migration: migration.join("\n") + "\n" };
}
