import { z } from "zod";

import type { InputParams } from "./auto-form";

import { getNestedParam } from "./auto-form";

export * from "./lang-value";

/**
 * The Zod schema of a multi-language string: an array of
 * `{ languageCode, value }`. Pair it with `multiLang` on `AutoFormInput`,
 * `AutoFormTextarea` or `AutoFormEditor` to edit one value per language. `minLength` and `maxLength` apply to each value.
 */
export const multiLangValueSchema = ({
  maxLength,
  minLength,
}: {
  maxLength?: number;
  minLength?: number;
} = {}) => {
  let value = z.string();
  if (minLength !== undefined) {
    value = value.min(minLength);
  }
  if (maxLength !== undefined) {
    value = value.max(maxLength);
  }

  return z.array(
    z.object({
      languageCode: z.string(),
      value,
    }),
  );
};

// The `value` constraints (min/max length) of a `multiLang` field live on the
// array item, so they arrive as `itemParams.value` rather than top-level
// `otherProps`. Pull them back out for the per-language input.
export const getMultiLangConstraints = (
  itemParams?: InputParams,
): { maxLength?: number; minLength?: number } => {
  const valueParams = itemParams
    ? getNestedParam(itemParams, "value")
    : undefined;

  if (!valueParams || typeof valueParams !== "object") {
    return {};
  }

  return {
    maxLength:
      "maxLength" in valueParams && typeof valueParams.maxLength === "number"
        ? valueParams.maxLength
        : undefined,
    minLength:
      "minLength" in valueParams && typeof valueParams.minLength === "number"
        ? valueParams.minLength
        : undefined,
  };
};
