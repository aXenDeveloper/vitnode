import { z } from "zod";

import { CONTENT_ATTRIBUTION_NAME_MAX_LENGTH } from "../const";

const CONTROL_CHARACTERS = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]/u;
const VISIBLE_CHARACTER = /[\p{L}\p{N}\p{P}\p{S}]/u;
const HTML_TAG = /<\/?[a-z!][^>]*>?/i;
const HTML_ENTITY = /&(?:#\d+|#x[\da-f]+|[a-z][\da-z]*);/i;
const EMAIL_ADDRESS = /[^\s@]+@[^\s@]+\.[^\s@]+/;

const guestName = z
  .string()
  .trim()
  .min(1, "is empty")
  .max(
    CONTENT_ATTRIBUTION_NAME_MAX_LENGTH,
    `is longer than ${CONTENT_ATTRIBUTION_NAME_MAX_LENGTH} characters`,
  )
  .refine(name => VISIBLE_CHARACTER.test(name), "has no visible character")
  .refine(
    name => !CONTROL_CHARACTERS.test(name),
    "has control or text-direction characters",
  )
  .refine(
    name => !HTML_TAG.test(name) && !HTML_ENTITY.test(name),
    "has HTML in it; send the decoded plain text",
  )
  .refine(name => !EMAIL_ADDRESS.test(name), "has an email address in it");

/**
 * What a caller may say about the author of a record that has no account. Only
 * a guest has a name, and unknown keys are refused.
 */
export const contentHistoricalAttributionSchema = z.discriminatedUnion("type", [
  z.strictObject({ name: guestName, type: z.literal("guest") }),
  z.strictObject({ type: z.literal("deleted") }),
  z.strictObject({ type: z.literal("anonymous") }),
  z.strictObject({ type: z.literal("unknown") }),
]);

/**
 * Who wrote a record that has no account.
 *
 * - `guest`: a name the source showed publicly. Plain text, trimmed, 1 to 255
 *   characters, with no control characters, HTML or email address.
 * - `deleted`: the account is known to have been deleted.
 * - `anonymous`: the author was anonymized.
 * - `unknown`: nothing reliable is known.
 */
export type ContentHistoricalAttribution = z.output<
  typeof contentHistoricalAttributionSchema
>;
