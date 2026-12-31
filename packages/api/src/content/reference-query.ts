/** A portable, ordered document link. Keys stay strings, including bigint ids. */
export interface ContentReference {
  targetKey: string;
  targetType: string;
}

type Scalar = string | number | boolean;
export type ReferenceFilter =
  | { and: readonly ReferenceFilter[] }
  | { or: readonly ReferenceFilter[] }
  | { field: string; in: readonly Scalar[] }
  | { field: string; between: readonly [number, number] };

/** Compile once, with bounded depth and cost even when a branch is never visited. */
const compile = <T extends ContentReference>(
  filter: ReferenceFilter,
  fields: ReadonlySet<string>,
  budget: { left: number },
  depth = 1,
): ((row: T) => boolean) => {
  if (depth > 4 || --budget.left < 0)
    throw new RangeError("Query too complex.");
  if ("and" in filter || "or" in filter) {
    const all = "and" in filter;
    const nodes = all ? filter.and : filter.or;
    if (!nodes.length || nodes.length > 16)
      throw new RangeError("Expected 1–16 clauses.");
    const tests = nodes.map(node =>
      compile<T>(node, fields, budget, depth + 1),
    );
    return row =>
      all ? tests.every(test => test(row)) : tests.some(test => test(row));
  }
  const { field } = filter;
  if (!fields.has(field)) throw new TypeError("Field unavailable.");
  if ("in" in filter) {
    if (filter.in.length > 100) throw new RangeError("Too many operands.");
    const choices = new Set<unknown>(filter.in);
    return row =>
      Object.hasOwn(row, field) && choices.has(Reflect.get(row, field));
  }
  const [min, max] = filter.between;
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min)
    throw new RangeError("Invalid range.");
  return row => {
    const value: unknown = Object.hasOwn(row, field)
      ? Reflect.get(row, field)
      : null;
    return typeof value === "number" && value >= min && value <= max;
  };
};

/**
 * Filter and page an already authorized, bounded reference set. The server
 * supplies the allowlist. Resolve aggregated columns before calling this.
 */
export const queryContentReferences = <T extends ContentReference>(
  visible: readonly T[],
  fields: readonly (keyof T & string)[],
  options: {
    where?: ReferenceFilter;
    first?: number;
    after?: string;
    order?: { by: keyof T & string; direction: "asc" | "desc" };
    average?: keyof T & string;
  } = {},
) => {
  const size = options.first ?? 20;
  const { average, order, where, after } = options;
  if (visible.length > 500 || !Number.isInteger(size) || size < 1 || size > 100)
    throw new RangeError("Expected at most 500 references and 1–100 results.");
  const allowed = new Set<string>(fields);
  if ((order && !allowed.has(order.by)) || (average && !allowed.has(average)))
    throw new TypeError("Field unavailable.");

  const rows = where
    ? visible.filter(compile<T>(where, allowed, { left: 32 }))
    : [...visible];
  const cursor = (row: T) => JSON.stringify([row.targetType, row.targetKey]);
  if (new Set(rows.map(cursor)).size !== rows.length)
    throw new TypeError("Duplicate reference.");
  if (order) {
    const { by, direction } = order;
    rows.sort((a, b) => {
      const x = a[by];
      const y = b[by];
      const diff =
        typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x).localeCompare(String(y), "en");
      return (
        (direction === "asc" ? diff : -diff) ||
        cursor(a).localeCompare(cursor(b), "en")
      );
    });
  }
  const start =
    after === undefined ? 0 : rows.findIndex(row => cursor(row) === after) + 1;
  if (after !== undefined && !start) throw new RangeError("Cursor expired.");
  const edges = rows.slice(start, start + size);
  const values: number[] = [];
  if (average) {
    for (const row of rows) {
      const value = row[average];
      if (typeof value === "number" && Number.isFinite(value))
        values.push(value);
    }
  }
  return {
    edges,
    total: rows.length,
    average: values.length
      ? values.reduce<number>((sum, value) => sum + value, 0) / values.length
      : null,
    next: start + size < rows.length ? cursor(edges[edges.length - 1]) : null,
  };
};
