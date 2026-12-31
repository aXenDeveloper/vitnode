/** A node attribute as text, or `null` when it holds anything else. */
export const stringAttributeOf = (value: unknown): null | string =>
  typeof value === "string" ? value : null;

/** A node attribute as a number, or `null` when it holds anything else. */
export const numberAttributeOf = (value: unknown): null | number =>
  typeof value === "number" ? value : null;
