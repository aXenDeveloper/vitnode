import { z } from "zod";

export const PASSAGE_MAX = 4000;

export const PASSAGE_KINDS = [
  "member",
  "roles",
  "reply",
  "reaction",
  "posts",
  "date",
] as const;

export const zodPassageRule = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("member") }),
  z.strictObject({
    kind: z.literal("roles"),
    ids: z.array(z.number().int().positive().max(2147483647)).min(1).max(25),
  }),
  z.strictObject({ kind: z.literal("reply") }),
  z.strictObject({ kind: z.literal("reaction") }),
  z.strictObject({
    kind: z.literal("posts"),
    minimum: z.number().int().min(1).max(10000),
  }),
  z.strictObject({ kind: z.literal("date"), at: z.iso.datetime() }),
]);

export const zodPassage = z.strictObject({
  rule: zodPassageRule,
  text: z.string().trim().min(1).max(PASSAGE_MAX),
});

export type Passage = z.infer<typeof zodPassage>;
export type PassageRule = Passage["rule"];

/** A public hint. Never serialize the protected text or role membership here. */
export const passageHint = (rule: PassageRule) => ({
  kind: rule.kind,
  at: rule.kind === "date" ? rule.at : null,
  minimum: rule.kind === "posts" ? rule.minimum : null,
});

export const zodPassageView = z.object({
  hint: z
    .object({
      kind: z.enum(PASSAGE_KINDS),
      at: z.string().nullable(),
      minimum: z.number().nullable(),
    })
    .nullable(),
  text: z.string().nullable(),
});

export type PassageView = z.infer<typeof zodPassageView>;

/** Catch the same passage pasted back into the public body, including undo. */
export const duplicatesPublicText = (
  text: string,
  title: string,
  body: string,
) => {
  const clean = (value: string) => value.trim().replace(/\s+/gu, " ");
  const passage = clean(text);

  return clean(title).includes(passage) || clean(body).includes(passage);
};
