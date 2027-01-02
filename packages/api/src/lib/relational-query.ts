import type { Context } from "hono";

import { is, SQL, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import type { QueryContext } from "./query-resource";
import type { RecordScope } from "./record-store";

import { jsonResource } from "./json-resource";
import { identifier, rowsOf } from "./relational-helpers";

type Row = Record<string, unknown>;
type MaybeAsync<T> = T | Promise<T>;
type Scope<User> = QueryContext & { user: User };
type ReadScope<User> = Scope<User> & { query: Record<string, string> };

/** Server-owned projection, access rules and write command for one relation. */
export interface RelationOptions<User, Input = Row> {
  table: string;
  /** Include the integer primary key id and the non-null sort column. */
  columns: readonly string[];
  /** A mandatory SQL predicate, including all visibility checks. */
  where: (scope: ReadScope<User>) => MaybeAsync<SQL>;
  /** Text or integer sort key. Ties use id in the same direction. */
  order?: readonly [string, "asc" | "desc", ("text" | "integer")?];
  /** Page size from 1 to 100. Defaults to 20. */
  limit?: number;
  /** Public metadata for the current actor, including empty pages. */
  meta?: (scope: ReadScope<User>) => MaybeAsync<Row>;
  /** Batch related data for the visible page only. */
  enrich?: (scope: ReadScope<User>, rows: Row[]) => MaybeAsync<Row[]>;
  /** Defaults to a JSON object with unknown values. */
  input?: z.ZodType<Input>;
  /** Authorize inside the transaction. Only true commits the changes. */
  change: (scope: Scope<User>, input: Input) => MaybeAsync<boolean>;
}

function encode(position: unknown) {
  return btoa(encodeURIComponent(JSON.stringify(position)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decode(cursor: string): unknown {
  if (cursor.length > 8192 || !/^[\w-]+$/.test(cursor)) return null;
  try {
    const data = atob(cursor.replaceAll("-", "+").replaceAll("_", "/"));
    const position: unknown = JSON.parse(decodeURIComponent(data));

    return encode(position) === cursor ? position : null;
  } catch {
    return null;
  }
}

/** Share operations across hosts. Validate writes with input. A null page means a bad cursor. */
export function relationOperations<User, Input = Row>(
  options: RelationOptions<User, Input>,
) {
  const { columns, limit = 20, order = ["id", "desc"] } = options;
  const [sort, direction, kind = sort === "id" ? "integer" : "text"] = order;
  if (
    !Array.isArray(columns) ||
    !columns.includes("id") ||
    !columns.includes(sort) ||
    new Set(columns).size !== columns.length ||
    (direction !== "asc" && direction !== "desc") ||
    (kind !== "text" && kind !== "integer") ||
    (sort === "id" && kind !== "integer") ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    typeof options.where !== "function"
  ) {
    throw new TypeError("Invalid relation options");
  }
  const table = identifier(options.table);
  const fields = sql.join(columns.map(identifier), sql`, `);
  const key = identifier(sort);
  const dir = direction === "asc" ? sql`asc` : sql`desc`;
  const compare = direction === "asc" ? sql`>` : sql`<`;
  const by = sort === "id" ? sql`id ${dir}` : sql`${key} ${dir}, id ${dir}`;
  const position = z.tuple([
    z.literal(options.table),
    z.literal(sort),
    z.literal(direction),
    kind === "integer"
      ? z.int32()
      : z
          .string()
          .max(512)
          .refine(s => !s.includes("\0")),
    z.int32(),
  ]);
  const input = options.input ?? z.record(z.string(), z.unknown());

  return {
    input: input as z.ZodType<Input>,
    read: async (
      { db, user }: RecordScope<User>,
      { cursor, ...query }: Record<string, string> = {},
    ) => {
      let seek = sql.empty();
      if (cursor !== undefined) {
        const parsed = position.safeParse(decode(cursor));
        if (!parsed.success) return null;
        const [, , , value, id] = parsed.data;
        if (sort === "id" && value !== id) return null;
        seek =
          sort === "id"
            ? sql`and id ${compare} ${id}`
            : sql`and (${key}, id) ${compare} (${value}, ${id})`;
      }

      const scope = { db, user, query };
      const policy = await options.where(scope);
      if (!is(policy, SQL)) throw new TypeError("Expected a SQL predicate");
      const result = await db.execute(sql`
        select ${fields} from ${table}
        where (${policy}) ${seek}
        order by ${by} limit ${limit + 1}
      `);
      const batch = rowsOf(result);
      const rows = batch.slice(0, limit);
      const last = rows.at(-1);
      const next =
        last && batch.length > limit
          ? encode(
              position.parse([
                options.table,
                sort,
                direction,
                last[sort],
                last.id,
              ]),
            )
          : null;

      return {
        rows: options.enrich ? await options.enrich(scope, rows) : rows,
        next,
        ...(options.meta ? { meta: await options.meta(scope) } : {}),
      };
    },
    write: async ({ db, user }: RecordScope<User>, data: Input) => {
      const rejected = new Error("Relation change rejected");
      try {
        await db.transaction(async tx => {
          const accepted = await options.change({ db: tx, user }, data);
          if (!Object.is(accepted, true)) throw rejected;
        });

        return true;
      } catch (error) {
        if (error === rejected) return false;
        throw error;
      }
    },
  };
}

/** Mount a private GET and POST pair with request-scoped services from the host. */
export function bindRelations<User>(
  resolve: (c: Context) => MaybeAsync<RecordScope<User> | null>,
) {
  return function relations<Input = Row>(
    options: RelationOptions<User, Input>,
  ) {
    const operations = relationOperations(options);

    return jsonResource({
      actor: resolve,
      input: operations.input,
      read: async (scope, query) => {
        const page = await operations.read(scope, query);
        if (!page) throw new HTTPException(400);

        return page;
      },
      write: operations.write,
    });
  };
}
