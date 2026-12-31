/** A constraint read from the schema's params, when it is a number. */
export const numberOrUndefined = (value: unknown) =>
  typeof value === "number" ? value : undefined;

/** A constraint read from the schema's params, when it is text. */
export const stringOrUndefined = (value: unknown) =>
  typeof value === "string" ? value : undefined;
