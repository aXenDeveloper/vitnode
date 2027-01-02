import { z } from "zod";

const kinds = {
  count: z.int().nonnegative(),
  flag: z.boolean(),
  instant: z.iso.datetime(),
  int: z.int().positive(),
  strings: z.array(z.string()),
  text: z.string().trim().min(1),
};

type Kind = keyof typeof kinds;
type Value<K> = K extends Kind
  ? z.output<(typeof kinds)[K]>
  : K extends `${infer Key extends Kind}?`
    ? z.output<(typeof kinds)[Key]> | undefined
    : never;

export type FieldMap = Record<string, Kind | `${Kind}?`>;
export type ActionMap = Record<
  string,
  Record<string, Exclude<Kind, "strings">>
>;
export type Fields<F extends FieldMap> = { [K in keyof F]: Value<F[K]> };
export type PublicRecord<F extends FieldMap> = Fields<F> & {
  allowed: string[];
  id: number;
};

export interface RecordInput extends Record<string, unknown> {
  id?: number;
  op: string;
}

export interface RecordData<F extends FieldMap> {
  allowed: string[];
  rows: PublicRecord<F>[];
  next?: string;
}

export interface RecordContract<F extends FieldMap, A extends ActionMap> {
  actions: A;
  input: z.ZodType<RecordInput>;
  output: z.ZodType<RecordData<F>>;
}

const shape = (fields: FieldMap) =>
  Object.fromEntries(
    Object.entries(fields).map(([name, kind]) => {
      if (
        !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(name) ||
        ["id", "op", "allowed", "constructor", "prototype"].includes(name)
      ) {
        throw new TypeError("Reserved or invalid field name");
      }
      const key = kind.replace(/\?$/, "") as Kind;
      if (!Object.hasOwn(kinds, key)) throw new TypeError("Unknown field kind");

      return [name, kind.endsWith("?") ? kinds[key].optional() : kinds[key]];
    }),
  );

/** Share the public projection and command payloads. Private state stays server-side. */
export function recordContract<
  const F extends FieldMap,
  const A extends ActionMap,
>(fields: F, actions: A): RecordContract<F, A> {
  const names = Object.keys(actions);
  const seen = new Set<string>();
  const id = z.int().positive();
  const inputs = names.map(name => {
    const op = name.toLowerCase();
    if (
      !/^[a-z][a-z0-9_-]*$/.test(op) ||
      seen.has(op) ||
      op === "constructor"
    ) {
      throw new TypeError("Invalid or duplicate action");
    }
    seen.add(op);

    return z.strictObject({
      ...shape(actions[name] ?? {}),
      id: id.optional(),
      op: z.literal(op),
    });
  });
  const allowed = z.array(z.enum(names));
  const output = z.object({
    allowed,
    next: z.string().optional(),
    rows: z.array(z.object({ ...shape(fields), allowed, id })),
  });
  if (!inputs.length) throw new TypeError("Declare at least one action");

  return {
    actions,
    input: z.union(inputs) as z.ZodType<RecordInput>,
    output: output as unknown as z.ZodType<RecordData<F>>,
  };
}
