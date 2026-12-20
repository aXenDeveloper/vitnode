import { z } from "zod";

import { CONTENT_TAG_LIMITS, CONTENT_TAG_STATUSES } from "./normalize";

/** Issue message when a payload names one tag twice. */
export const CONTENT_TAG_DUPLICATE_MESSAGE = "A tag can be added only once.";

/**
 * A record's tags in a write payload: distinct positive tag ids, in display
 * order, at most `max`. An empty array clears the tags; leaving the key out of
 * an update keeps them.
 */
export const zodContentTagIds = (max: number) =>
  z
    .array(z.number().int().positive())
    .max(max, `Add at most ${max} tags.`)
    .refine(ids => new Set(ids).size === ids.length, {
      message: CONTENT_TAG_DUPLICATE_MESSAGE,
    });

/** One tag as readers see it on a record and in search. */
export const zodContentTagSummary = z.object({
  id: z.number().int(),
  label: z.string(),
  slug: z.string(),
});

/**
 * One tag as an author picks it: a summary with what the picker shows beside
 * the label. `pending` marks a suggestion that waits for staff - it is saved
 * with the record but readers do not see it until it is approved.
 */
export const zodContentTagChoice = zodContentTagSummary.extend({
  pending: z.boolean().optional(),
  recommended: z.boolean().optional(),
  /** Only some roles may add it, and the author is in one of them. */
  restricted: z.boolean().optional(),
});

/** A role a restricted tag names, as AdminCP shows it. */
export const zodContentTagRole = z.object({
  color: z.string().nullable(),
  id: z.number().int(),
  name: z.array(z.object({ languageCode: z.string(), name: z.string() })),
  prefix: z.string().nullable(),
});

/** A vocabulary entry as staff see it in AdminCP. */
export const zodContentTagAdmin = zodContentTagSummary.extend({
  aliases: z.array(z.string()),
  createdAt: z.date(),
  mergedInto: zodContentTagSummary.nullable(),
  /** Records carrying the tag, across every tagged content type. */
  usage: z.number().int(),
  /** Associations still waiting to move to the merge target. */
  pendingMerge: z.number().int(),
  recommended: z.boolean(),
  /** Roles that may add it; `null` is everyone. */
  roles: z.array(zodContentTagRole).nullable(),
  status: z.enum(CONTENT_TAG_STATUSES),
  /** The member who suggested it, for a `pending` tag. */
  suggestedBy: z
    .object({ id: z.number().int(), name: z.string(), nameCode: z.string() })
    .nullable(),
  updatedAt: z.date(),
});

/** A label staff type when creating or renaming a tag. */
export const zodContentTagLabel = z
  .string()
  .trim()
  .min(CONTENT_TAG_LIMITS.labelMinLength)
  .max(CONTENT_TAG_LIMITS.labelMaxLength);
