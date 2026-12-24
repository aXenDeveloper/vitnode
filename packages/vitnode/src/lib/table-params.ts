/**
 * The primitives every table's URL parameters are read through. Sortable
 * columns, search, default page size and filters stay each table's own policy.
 */

/** The first value for a key, since only one can reach the API. */
export const readFirstValue = (
  value: null | string | string[] | undefined,
): string => {
  if (Array.isArray(value)) return value[0] ?? "";

  return value ?? "";
};

/**
 * A search value of unknown provenance, as the string the API would see.
 *
 * `undefined` for anything that has no single sensible spelling - an object, a
 * `null`, a `NaN` - so the caller's own validation decides what to do with the
 * absence rather than being handed `"[object Object]"`.
 */
export const asSearchValue = (value: unknown): string | undefined => {
  const one = Array.isArray(value) ? (value[0] as unknown) : value;

  if (typeof one === "string") return one;
  if (typeof one === "number") {
    return Number.isFinite(one) ? String(one) : undefined;
  }
  if (typeof one === "boolean") return String(one);

  return undefined;
};

/**
 * A page size the API will accept, clamped to `max`, or nothing.
 *
 * Digits only: `"1e3"`, `"1.5"` and `"-1"` are not page sizes a URL should be
 * able to ask for, and a rejection here means the caller falls back to its own
 * default rather than passing a number the route would refuse.
 */
export const readPageSize = (raw: string, max: number): string | undefined => {
  if (!/^\d+$/.test(raw)) return undefined;

  const size = Number(raw);
  if (!Number.isSafeInteger(size) || size < 1) return undefined;

  return String(Math.min(size, max));
};

/** Reject out-of-range IDs and page numbers instead of clamping to another record. */
export const readPositiveInt = (input: unknown, max: number) => {
  const raw = asSearchValue(input);
  if (raw === undefined || !/^\d+$/.test(raw)) return undefined;
  const value = Number(raw);

  return Number.isSafeInteger(value) && value > 0 && value <= max
    ? value
    : undefined;
};

/** Offset tables omit the first page and default size from their URLs. */
export const offsetPagination = (
  input: Record<string, unknown>,
  defaultSize: number,
) => {
  const page = readPositiveInt(input.page, 10_000);
  const first = readPageSize(asSearchValue(input.first) ?? "", 100);

  return {
    ...(page === undefined || page === 1 ? {} : { page }),
    ...(first === undefined || Number(first) === defaultSize
      ? {}
      : { first: Number(first) }),
  };
};
