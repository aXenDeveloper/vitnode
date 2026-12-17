import type {
  ColumnDataBigIntConstraint,
  ColumnDataNumberConstraint,
  Placeholder,
  SQL,
} from "drizzle-orm";
import type {
  PgColumn,
  PgColumnBaseConfig,
  PgTable,
  PgTableWithColumns,
  TableConfig,
} from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import {
  and,
  asc,
  count,
  desc,
  gt,
  ilike,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { containsLikePattern } from "@/lib/api/like-pattern";

import type { PaginationCursor } from "./pagination-cursor";

import {
  cursorIdentifierForColumn,
  cursorIdentifierOf,
  cursorTextCast,
  cursorValueForColumn,
  cursorValueIsCanonicalText,
  cursorValueOf,
  decodePaginationCursor,
  encodePaginationCursor,
  isCursorSortableColumn,
  isPaginationIdentifierColumn,
} from "./pagination-cursor";

/** Nobody may ask for more than this in one page, whatever they send. */
const MAX_PAGE_SIZE = 100;

export const PAGINATION_CURSOR_FIELD = "__cursorValue";

/** What a page query must spread into its projection. */
export type PaginationCursorSelection = Record<
  typeof PAGINATION_CURSOR_FIELD,
  PgColumn | SQL<string>
>;

function parsePaginationParams(params: {
  query: { cursor?: string; first?: string; last?: string; page?: string };
}): { cursor?: string; first?: number; last?: number; page?: number } {
  const whole = (
    raw: string | undefined,
    name: string,
    max?: number,
  ): number | undefined => {
    if (raw === undefined || raw === "") return undefined;

    const parsed = Number(raw);
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
      throw new HTTPException(400, {
        message: `"${name}" must be a whole number greater than zero.`,
      });
    }

    return max === undefined ? parsed : Math.min(parsed, max);
  };

  const first = whole(params.query.first, "first", MAX_PAGE_SIZE);
  const last = whole(params.query.last, "last", MAX_PAGE_SIZE);
  const page = whole(params.query.page, "page");

  if (first !== undefined && last !== undefined) {
    throw new HTTPException(400, {
      message: 'Use either "first" or "last", not both.',
    });
  }

  if (page !== undefined && last !== undefined) {
    throw new HTTPException(400, {
      message: 'Use either "page" or "last", not both.',
    });
  }

  const cursor = params.query.cursor?.trim();

  if (page !== undefined && cursor !== undefined && cursor !== "") {
    throw new HTTPException(400, {
      message: 'Use either "page" or "cursor", not both.',
    });
  }

  return { cursor: cursor === "" ? undefined : cursor, first, last, page };
}

function effectiveDirection(
  isForward: boolean,
  order: "asc" | "desc",
): "asc" | "desc" {
  if (isForward) return order;

  return order === "asc" ? "desc" : "asc";
}

function required(value: SQL | undefined): SQL {
  if (!value) throw new Error("Expected a pagination condition.");

  return value;
}

function buildCursorCondition({
  column,
  cursor,
  direction,
  isPrimaryOrder,
  primary,
}: {
  column: PgColumn;
  cursor: PaginationCursor;
  direction: "asc" | "desc";
  isPrimaryOrder: boolean;
  primary: PgColumn;
}): SQL {
  const after = direction === "asc" ? gt : lt;
  const identifier = sql`${sql.param(
    cursorIdentifierForColumn(primary, cursor.id),
    primary,
  )}`;

  // The identifier is the whole tuple when the list is ordered by it, so there
  // is no second half to compare and no null block to worry about.
  if (isPrimaryOrder) return after(primary, identifier);

  const boundary = boundaryValue(column, cursor);

  const afterTuple =
    direction === "asc"
      ? sql`(${column}, ${primary}) > (${boundary}, ${identifier})`
      : sql`(${column}, ${primary}) < (${boundary}, ${identifier})`;

  if (direction === "asc") {
    // NULLS LAST: a null cursor is inside the trailing block, and everything
    // that is not null is already behind us.
    if (cursor.value === null) {
      return required(and(isNull(column), gt(primary, identifier)));
    }

    return column.notNull
      ? afterTuple
      : required(or(afterTuple, isNull(column)));
  }

  // NULLS FIRST: a null cursor is inside the *leading* block, so the rest of
  // that block comes first and every non-null row follows it.
  if (cursor.value === null) {
    return required(
      or(and(isNull(column), lt(primary, identifier)), isNotNull(column)),
    );
  }

  return afterTuple;
}

function boundaryValue(column: PgColumn, cursor: PaginationCursor): SQL {
  const value = cursorValueForColumn(column, cursor.value);

  if (cursorValueIsCanonicalText(column)) {
    return sql`${String(value)}::${cursorTextCast(column)}`;
  }

  return sql`${sql.param(value, column)}`;
}

function buildSearchWhere(
  search: PgColumn[] | undefined,
  term: string | undefined,
): SQL | undefined {
  const trimmed = term?.trim();
  if (!search?.length || !trimmed) return undefined;

  const pattern = containsLikePattern(trimmed);

  return or(...search.map(column => ilike(column, pattern)));
}

async function fetchTotalCount(
  c: Context,
  table: PgTable,
  where: SQL | undefined,
): Promise<number> {
  const [{ count: totalCount }] = await c
    .get("db")
    .select({ count: count() })
    .from(table)
    .where(where);

  return totalCount;
}

/**
 * A stable row identifier: an integer, bigint or UUID column.
 *
 * Drizzle refines these types (`serial` is `number int32`, bigint is
 * `bigint int64`, UUID is `string uuid`), so the bound includes their refined
 * forms. The first generic stays broad because built `PgColumn`s expose it that
 * way, as Drizzle's own `AnyPgColumn` does.
 */
type PaginationIdentifierDataType =
  | "bigint"
  | "number"
  | "string int64"
  | "string uuid"
  | `bigint ${ColumnDataBigIntConstraint}`
  | `number ${ColumnDataNumberConstraint}`;

export type PaginationCursorColumn = PgColumn<
  // oxlint-disable-next-line typescript/no-explicit-any
  any,
  PgColumnBaseConfig<PaginationIdentifierDataType>
>;

interface PaginationOptions<
  QueryMin extends Record<string, unknown>,
  T extends TableConfig,
> {
  c: Context;
  /** The sort column (a column of `table`) and direction. */
  orderBy: {
    column: PgColumn;
    order: "asc" | "desc";
  };
  params: {
    query: {
      cursor?: string;
      first?: string;
      last?: string;
      page?: string;
      search?: string;
    };
  };
  /** The table's unique id column, the ordering's tiebreaker. */
  primaryCursor: PaginationCursorColumn;
  /**
   * Runs the page query with the `where`, `orderBy`, `limit` and `offset` it is
   * given - `limit` is one more than the page size, to detect a next page.
   */
  query: (args: {
    /**
     * Spread this into the projection: `.select({ ...fields, ...cursorSelection })`.
     *
     * Not optional in practice. It is how the cursor value is read out of the
     * same statement as the row, and a query that omits it can only be paged by
     * a column it happens to have selected itself.
     */
    cursorSelection: PaginationCursorSelection;
    limit: number | Placeholder<string, unknown>;
    offset: number;
    orderBy: SQL;
    where: SQL | undefined;
  }) => Promise<QueryMin[]>;
  /** Text columns `params.query.search` is matched against. */
  search?: T["columns"][keyof T["columns"]][];
  /** The table being paged, for the total count and the cursor columns. */
  table: Omit<PgTableWithColumns<T>, "enableRLS">;
  /** Your own filter, applied to the page and to `totalCount`. */
  where?: SQL;
}

interface PaginationResult<QueryMin, Total extends null | number> {
  edges: Omit<QueryMin, typeof PAGINATION_CURSOR_FIELD>[];
  pageInfo: {
    count: number;
    currentPage: null | Total;
    /** An opaque cursor. Hand it back as `cursor`; never parse it. */
    endCursor: null | string;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    pageSize: number;
    startCursor: null | string;
    totalCount: Total;
    totalPages: Total;
  };
}

/**
 * Pages a Drizzle query by cursor (`first`/`last` + `cursor`) or by page
 * number (`page`), and returns `{ edges, pageInfo }` ready for a list route.
 * Server-only.
 *
 * Rows are ordered by `orderBy.column` with `primaryCursor` as the tiebreaker,
 * so pages never skip or repeat rows. Page size defaults to 50 and is capped at
 * 100. With `search`, `params.query.search` filters to rows where any of those
 * columns contains the term (case-insensitive).
 *
 * Validate the query with {@link zodPaginationQuery} and describe the response
 * with {@link zodPaginationPageInfo}. A cursor-only feed can pass
 * `includeTotal: false` to skip the count query. Both totals then return
 * `null` and the response schema is {@link zodCursorPageInfo}. A page number
 * requires totals so the server can clamp it to the last page.
 *
 * @throws `HTTPException(400)` for invalid or conflicting paging params, a
 * tampered or stale cursor, a `primaryCursor` that is not an integer, bigint
 * or UUID column, or an order column that cannot be paged.
 *
 * @example
 * ```ts
 * const { edges, pageInfo } = await withPagination({
 *   c,
 *   params: { query: c.req.valid("query") },
 *   table: core_logs,
 *   primaryCursor: core_logs.id,
 *   orderBy: { column: core_logs.createdAt, order: "desc" },
 *   query: async ({ cursorSelection, limit, offset, where, orderBy }) =>
 *     await c
 *       .get("db")
 *       .select({ ...cursorSelection, id: core_logs.id, content: core_logs.content })
 *       .from(core_logs)
 *       .where(where)
 *       .orderBy(orderBy)
 *       .limit(limit)
 *       .offset(offset),
 * });
 * ```
 */
export function withPagination<
  QueryMin extends Record<string, unknown>,
  T extends TableConfig,
>(
  options: PaginationOptions<QueryMin, T> & { includeTotal: false },
): Promise<PaginationResult<QueryMin, null>>;
export function withPagination<
  QueryMin extends Record<string, unknown>,
  T extends TableConfig,
>(
  options: PaginationOptions<QueryMin, T> & { includeTotal?: true },
): Promise<PaginationResult<QueryMin, number>>;
export async function withPagination<
  QueryMin extends Record<string, unknown>,
  T extends TableConfig,
>({
  query,
  table,
  params,
  search,
  where: whereFromParams,
  primaryCursor,
  orderBy: orderByFromParams,
  c,
  includeTotal = true,
}: PaginationOptions<QueryMin, T> & {
  includeTotal?: boolean;
}): Promise<PaginationResult<QueryMin, null | number>> {
  const {
    cursor: rawCursor,
    first,
    last,
    page: requestedPage,
  } = parsePaginationParams(params);

  if (!includeTotal && requestedPage !== undefined) {
    throw new HTTPException(400, {
      message: 'A numbered "page" requires totals.',
    });
  }

  const isForward = last === undefined;
  const direction = effectiveDirection(isForward, orderByFromParams.order);
  const orderFn = direction === "asc" ? asc : desc;

  const primary = table[primaryCursor.name];
  const orderName = orderByFromParams.column.name;
  const orderColumn = table[orderName] as PgColumn;
  const isPrimaryOrder = orderName === primaryCursor.name;

  if (!isPaginationIdentifierColumn(primary)) {
    throw new HTTPException(400, {
      message: `The "${primaryCursor.name}" primary cursor must be an integer, bigint or UUID column.`,
    });
  }

  // A column with no total order Postgres and JavaScript agree on cannot be
  // paged at all, so it is refused rather than served for one page and then
  // quietly wrong on the next.
  if (!isCursorSortableColumn(orderColumn)) {
    throw new HTTPException(400, {
      message: `Results cannot be ordered by "${orderName}".`,
    });
  }

  /**
   * The ordered tuple, `(requested column, identifier)`.
   *
   * The tiebreaker is not decoration: without it the ordering is partial, so
   * every row sharing an `updatedAt` sits wherever Postgres feels like putting
   * it, and a page boundary landing inside a tie skips or repeats rows. With it
   * the ordering is total - and the cursor predicate below compares the *same*
   * tuple, which is the invariant this whole module rests on.
   */
  const orderBy: SQL = isPrimaryOrder
    ? orderFn(primary)
    : sql`${orderFn(orderColumn)}, ${orderFn(primary)}`;

  const cursor =
    rawCursor === undefined
      ? undefined
      : decodePaginationCursor(rawCursor, {
          column: orderName,
          primary,
        });

  const searchWhere = buildSearchWhere(search, params.query.search);
  const baseWhere =
    whereFromParams && searchWhere
      ? and(whereFromParams, searchWhere)
      : (whereFromParams ?? searchWhere);

  const cursorWhere = cursor
    ? buildCursorCondition({
        column: orderColumn,
        cursor,
        direction,
        isPrimaryOrder,
        primary,
      })
    : undefined;
  const where =
    baseWhere && cursorWhere
      ? and(baseWhere, cursorWhere)
      : (baseWhere ?? cursorWhere);

  /**
   * The cursor value, projected by the page query itself.
   *
   * A temporal column goes through `::text` so no microsecond is lost on the way
   * out; everything else is exact in JavaScript already and is selected as it
   * is. Either way it rides along with the row, which is the point: a cursor
   * minted from a *second* read would describe wherever the boundary row had got
   * to by then, not where it was when it was chosen for this page.
   */
  const cursorSelection: PaginationCursorSelection = {
    [PAGINATION_CURSOR_FIELD]: cursorValueIsCanonicalText(orderColumn)
      ? sql<string>`${orderColumn}::text`
      : orderColumn,
  };

  const pageSize = first ?? last ?? 50;
  const limit = pageSize + 1;
  const pageAt = async (offset: number) =>
    await query({ cursorSelection, limit, offset, where, orderBy });

  // The count and the page run side by side. A numbered page is read at the
  // offset that was asked for, and read again only when the count says it is
  // past the end and has to be clamped onto the last page.
  const requestedOffset =
    requestedPage === undefined ? 0 : (requestedPage - 1) * pageSize;
  const [totalCount, speculativeEdges] = await Promise.all([
    includeTotal ? fetchTotalCount(c, table, baseWhere) : null,
    pageAt(requestedOffset),
  ]);

  const totalPages =
    totalCount === null ? null : Math.ceil(totalCount / pageSize);

  const currentPage =
    requestedPage === undefined
      ? null
      : Math.max(1, Math.min(requestedPage, totalPages ?? 1));

  const edges =
    currentPage === null || currentPage === requestedPage
      ? speculativeEdges
      : await pageAt((currentPage - 1) * pageSize);

  const hasMore = edges.length > pageSize;
  const slicedEdges = edges.slice(0, pageSize);
  const finalEdges =
    isForward || currentPage !== null ? slicedEdges : slicedEdges.reverse();

  const boundaries = cursorsFrom({
    edges: finalEdges,
    orderColumn,
    orderName,
    primaryColumn: primary,
    primaryName: primaryCursor.name,
  });

  return {
    pageInfo: {
      totalCount,
      totalPages,
      currentPage,
      pageSize,
      count: finalEdges.length,
      // An empty page has nothing to page from, so it never advertises a
      // neighbour it cannot hand out a cursor for.
      hasNextPage:
        finalEdges.length === 0 ? false : isForward ? hasMore : Boolean(cursor),
      hasPreviousPage:
        finalEdges.length === 0
          ? false
          : currentPage !== null
            ? currentPage > 1
            : isForward
              ? Boolean(cursor)
              : hasMore,
      ...boundaries,
    },
    edges: finalEdges.map(withoutCursorField),
  };
}

/**
 * The row as the caller asked for it, with pagination's own column taken back.
 *
 * The internal value is projected for one purpose and has no business in an
 * admin response, a public response, an OpenAPI schema, a search document or a
 * revision snapshot - all of which are built from what this returns.
 */
function withoutCursorField<QueryMin extends Record<string, unknown>>(
  row: QueryMin,
): Omit<QueryMin, typeof PAGINATION_CURSOR_FIELD> {
  if (!(PAGINATION_CURSOR_FIELD in row)) return row;

  const rest: Partial<QueryMin> = { ...row };
  delete rest[PAGINATION_CURSOR_FIELD];

  return rest as Omit<QueryMin, typeof PAGINATION_CURSOR_FIELD>;
}

/**
 * The two cursors a page hands back, read off the page itself.
 *
 * No query. That is the entire design: the value and the row come out of one
 * `SELECT`, so the tuple a cursor names is the tuple that actually decided where
 * the row sat.
 *
 * It used to be a second `SELECT` of the boundary rows by id, which looked
 * harmless and was not. Between the page query and that lookup another writer
 * can move the boundary row - so a row chosen at `(10:00, 42)` would be handed
 * back as a cursor saying `(14:00, 42)`, and the next page would start after
 * 14:00 and skip everything in between. A `DELETE` in the same window was worse:
 * the lookup returned nothing, the value became `null`, and for a nullable
 * ordering `null` is a *real* position inside the null block - so the walk
 * jumped there and abandoned the rest of the collection. Both are gone by
 * construction rather than by locking.
 */
function cursorsFrom({
  edges,
  orderColumn,
  orderName,
  primaryColumn,
  primaryName,
}: {
  edges: readonly Record<string, unknown>[];
  orderColumn: PgColumn;
  orderName: string;
  primaryColumn: PgColumn;
  primaryName: string;
}): { endCursor: null | string; startCursor: null | string } {
  const first = edges[0];
  const last = edges.at(-1);
  if (!first || !last) return { endCursor: null, startCursor: null };

  /**
   * Where the boundary value comes from, in order of preference.
   *
   * The projected field is the answer for every query built through this module.
   * A query that omits it can still be paged by a column it selected itself -
   * exact for a number, a string or a boolean, and from the same statement, so
   * the invariant holds. A temporal column is the one case with no safe
   * fallback: the row carries a `Date` that has already dropped the microseconds
   * the next comparison needs, so minting from it would hand out a cursor that
   * silently re-reads part of the page it came from.
   */
  const valueOf = (row: Record<string, unknown>): unknown => {
    if (PAGINATION_CURSOR_FIELD in row) return row[PAGINATION_CURSOR_FIELD];
    if (!cursorValueIsCanonicalText(orderColumn) && orderName in row) {
      return row[orderName];
    }

    throw new Error(
      `The page query for "${orderName}" must spread \`cursorSelection\` into its projection, so the cursor value is read from the same statement as the row.`,
    );
  };

  const mint = (row: Record<string, unknown>): string =>
    encodePaginationCursor({
      column: orderName,
      id: cursorIdentifierOf(primaryColumn, row[primaryName]),
      value: cursorValueOf(orderColumn, valueOf(row)),
    });

  return { endCursor: mint(last), startCursor: mint(first) };
}

/** A positive whole number, as a query string carries it. */
const zodPageSize = z
  .string()
  .regex(/^\d+$/, "Must be a whole number.")
  .refine(value => Number(value) >= 1, "Must be greater than zero.")
  .refine(value => Number.isSafeInteger(Number(value)), "Too large.");

/** The `pageInfo` a {@link withPagination} list route returns, for its response schema. */
export const zodPaginationPageInfo = z.object({
  totalCount: z.number(),
  totalPages: z.number(),
  currentPage: z.number().nullable(),
  pageSize: z.number(),
  count: z.number(),
  hasNextPage: z.boolean(),
  hasPreviousPage: z.boolean(),
  /**
   * Opaque. It encodes the ordered tuple the next page continues from, so it is
   * meaningless outside the ordering that produced it - hand it back unchanged.
   */
  startCursor: z.string().nullable(),
  endCursor: z.string().nullable(),
});

/** Response schema for cursor feeds that opt out of counting all matches. */
export const zodCursorPageInfo = zodPaginationPageInfo.extend({
  currentPage: z.null(),
  totalCount: z.null(),
  totalPages: z.null(),
});

/**
 * The paging query params {@link withPagination} reads - `cursor`, `first`,
 * `last`, `page` - for a list route's request schema. Extend it with your own
 * filters, sort options and `search`.
 */
export const zodPaginationQuery = z
  .object({
    cursor: z
      .string()
      .min(1)
      .max(512)
      // base64url, or a legacy numeric cursor. Anything else cannot be one.
      .regex(/^[A-Za-z0-9_-]+$/, "Invalid cursor.")
      .optional(),
    first: zodPageSize.optional(),
    last: zodPageSize.optional(),
    page: zodPageSize.optional(),
  })
  .refine(
    query => query.first === undefined || query.last === undefined,
    'Use either "first" or "last", not both.',
  )
  .refine(
    query => query.page === undefined || query.last === undefined,
    'Use either "page" or "last", not both.',
  )
  .refine(
    query => query.page === undefined || query.cursor === undefined,
    'Use either "page" or "cursor", not both.',
  );
