/** A calculation can only see the named, readable inputs. */
export interface CalculatedField {
  readonly dependsOn: readonly string[];
  readonly resolve: (values: Readonly<Record<string, unknown>>) => unknown;
}

/** Declare a derived value on a route projection. No column is created. */
export const computed = <
  const Names extends readonly [string, ...string[]],
>(options: {
  dependsOn: Names;
  resolve: (values: Readonly<Record<Names[number], unknown>>) => unknown;
}): CalculatedField => ({
  dependsOn: options.dependsOn,
  resolve: options.resolve,
});

export interface FieldRule {
  /** The field is returned only when this server-side decision is true. */
  read: boolean;
  /** The field can be changed only when this server-side decision is true. */
  write: boolean;
  /** A blank or absent value fails validation when this condition matches. */
  requiredWhen?: { field: string; equals: boolean | number | string };
}

const blank = (value: unknown) =>
  value === null ||
  value === undefined ||
  (typeof value === "string" && !value.trim()) ||
  (Array.isArray(value) && !value.length);

/**
 * Apply after record access checks in a custom route. Use server decisions
 * only and never grant a permission from the submitted values. Deny by default.
 * A computed value has no write path and inherits all dependency restrictions.
 */
export const createFieldPolicy = (
  rules: Record<string, FieldRule>,
  calculated: Record<string, CalculatedField> = {},
) => {
  for (const [name, rule] of Object.entries(rules)) {
    if (rule.requiredWhen && !Object.hasOwn(rules, rule.requiredWhen.field))
      throw new TypeError("Unknown condition field for " + name);
  }
  for (const [name, spec] of Object.entries(calculated)) {
    if (
      Object.hasOwn(rules, name) ||
      spec.dependsOn.some(key => !Object.hasOwn(rules, key))
    )
      throw new TypeError("Duplicate or unknown calculation input for " + name);
  }

  return {
    /** Use the projected object as the entire response, never merge it into the original. */
    project(row: Readonly<Record<string, unknown>>) {
      const result = Object.fromEntries(
        Object.entries(rules)
          .filter(([name, rule]) => rule.read && Object.hasOwn(row, name))
          .map(([name]) => [name, row[name]]),
      );
      const derived: [string, unknown][] = [];
      for (const [name, spec] of Object.entries(calculated)) {
        if (!spec.dependsOn.every(key => Object.hasOwn(result, key))) continue;
        const inputs = Object.fromEntries(
          spec.dependsOn.map(key => [key, result[key]]),
        );
        derived.push([name, spec.resolve(inputs)]);
      }
      return { ...result, ...Object.fromEntries(derived) };
    },

    /**
     * Run on the raw patch before defaults or parsing remove forbidden keys.
     * Pass the latest locked row so a partial update cannot bypass a condition.
     */
    validate(
      patch: Readonly<Record<string, unknown>>,
      current: Readonly<Record<string, unknown>> = {},
    ) {
      if (
        Object.keys(patch).some(
          key => !Object.hasOwn(rules, key) || !rules[key].write,
        )
      )
        return { ok: false, code: "forbidden" } as const;

      const next = { ...current, ...patch };
      for (const [name, rule] of Object.entries(rules)) {
        const condition = rule.requiredWhen;
        if (
          condition &&
          Object.hasOwn(next, condition.field) &&
          next[condition.field] === condition.equals &&
          blank(next[name])
        ) {
          if (!rule.read || !rules[condition.field].read)
            return { ok: false, code: "forbidden" } as const;
          return { ok: false, code: "required", field: name } as const;
        }
      }
      return { ok: true } as const;
    },
  };
};
