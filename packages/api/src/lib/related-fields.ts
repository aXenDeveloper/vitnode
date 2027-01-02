import { is, SQL, sql } from "drizzle-orm";
import { z } from "zod";

import type { QueryContext } from "./query-resource";

import { identifier, rowsOf } from "./relational-helpers";

type Row = Record<string, unknown>;

/** A server-defined child projection. Choose exactly one of list and count. */
export interface RelatedField<User> {
  table: string;
  /** Indexed child column referencing the parent id. */
  parent: string;
  /** Mandatory child visibility policy, evaluated for the current reader. */
  where: (scope: { user: User }) => SQL;
  /** Child column to collect in descending child id order. */
  list?: string;
  /** Per-parent list size, 1–100. Defaults to 10. */
  limit?: number;
  /** Count visible children whose column equals the bound value. */
  count?: readonly [column: string, value: string];
}

const projection = z.union([
  z.strictObject({
    list: z.string(),
    limit: z.int().min(1).max(100).default(10),
  }),
  z.strictObject({ count: z.tuple([z.string(), z.string()]) }),
]);
const parentId = z.int32();

/** Load every requested field in one query for the visible relation page. */
export function relatedFields<User>(
  fields: Record<string, RelatedField<User>>,
) {
  const columns = Object.entries(fields).map(([name, field]) => {
    const { table, parent, where, ...options } = field;
    if (name === "id" || typeof where !== "function") {
      throw new TypeError("Invalid related field");
    }
    const alias = identifier(name);
    const child = identifier(table);
    const key = identifier(parent);
    const spec = projection.parse(options);
    const value = identifier("list" in spec ? spec.list : spec.count[0]);

    return (user: User, rows: Row[]) => {
      if (rows.some(row => Object.hasOwn(row, name))) {
        throw new TypeError("Related field shadows a parent column");
      }
      const policy = where({ user });
      if (!is(policy, SQL) || !policy.queryChunks.length) {
        throw new TypeError("Expected a SQL predicate");
      }
      const source = sql`from ${child}
        where ${child}.${key} = _page.id and (${policy})`;

      return "list" in spec
        ? sql`array(select ${child}.${value} ${source}
            order by ${child}.id desc limit ${spec.limit}) as ${alias}`
        : sql`(select count(*)::int ${source}
            and ${child}.${value} = ${spec.count[1]}) as ${alias}`;
    };
  });

  return async ({ db, user }: QueryContext & { user: User }, rows: Row[]) => {
    if (!rows.length || !columns.length) return rows;
    if (rows.length > 100) throw new RangeError("Expected at most 100 parents");
    const ids = [...new Set(rows.map(row => parentId.parse(row.id)))];
    const keys = ids.map(id => sql`${id}`);
    const select = columns.map(column => column(user, rows));
    const result = await db.execute(sql`
      select _page.id, ${sql.join(select, sql`, `)}
      from unnest(array[${sql.join(keys, sql`, `)}]::int[]) as _page(id)
    `);
    const byId = new Map(
      rowsOf(result).map(({ id, ...values }) => [id, values]),
    );

    return rows.map(row => ({ ...byId.get(row.id), ...row }));
  };
}
