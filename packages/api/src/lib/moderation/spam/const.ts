import { z } from "zod";

/**
 * Word filter and anti-spam contracts shared by the API, the AdminCP and the
 * Moderator CP. Browser-safe: constants, Zod schemas and types only.
 */

/** `word` matches whole words only; `contains` matches anywhere in the text. */
export const FILTER_MATCH = ["word", "contains"] as const;

export type FilterMatch = (typeof FILTER_MATCH)[number];

/**
 * What a match does: `replace` rewrites the text and saves it, `moderate`
 * saves it into the approval queue, `reject` refuses the save.
 */
export const FILTER_ACTIONS = ["replace", "moderate", "reject"] as const;

export type FilterAction = (typeof FILTER_ACTIONS)[number];

/** What a role's members below the trust threshold may do with links. */
export const NEW_MEMBER_LINK_POLICIES = [
  "allow",
  "moderate",
  "reject",
] as const;

export type NewMemberLinkPolicy = (typeof NEW_MEMBER_LINK_POLICIES)[number];

export const WORD_FILTER_LIMITS = {
  /** The most filters one install keeps; the matcher runs every one on every save. */
  maxFilters: 500,
  patternMaxLength: 200,
  replacementMaxLength: 200,
  /** `*` per pattern. Each one is a backtracking point, so it stays small. */
  maxWildcards: 2,
} as const;

/** A member meeting both is trusted: the new-member link rules stop applying. */
export const NEW_MEMBER_TRUST = {
  minAccountAgeHours: 24,
  minApprovedPosts: 3,
} as const;

export const zodFilterReason = z.discriminatedUnion("code", [
  z.object({ code: z.literal("filtered_word"), words: z.array(z.string()) }),
  z.object({ code: z.literal("new_member_link") }),
]);

/** Why a write waits in the approval queue, as stored on the submission. */
export type FilterReason = z.infer<typeof zodFilterReason>;

/** One word filter as the AdminCP and the matcher read it. */
export interface WordFilterRule {
  action: FilterAction;
  applyToProfiles: boolean;
  enabled: boolean;
  id: number;
  match: FilterMatch;
  /** Normalized; `*` matches any run of letters and digits. */
  pattern: string;
  /** For `replace`; `null` masks the match with one `*` per character. */
  replacement: null | string;
}

export const zodWordFilterRule = z.object({
  action: z.enum(FILTER_ACTIONS),
  applyToProfiles: z.boolean(),
  enabled: z.boolean(),
  id: z.number().int(),
  match: z.enum(FILTER_MATCH),
  pattern: z.string(),
  replacement: z.string().nullable(),
});

/** The error key a filtered profile or sign-up answers with. */
export const CONTENT_FILTERED_ERROR = "core.errors.content_filtered";
