import type { MultiLangValue } from "@vitnode/api/lib/helpers/lang-value";

import { COLOR_PRESETS } from "@vitnode/api/lib/color-presets";
import { resolveLangValue } from "@vitnode/api/lib/helpers/lang-value";
import { z } from "zod";

// Browser-safe: the AdminCP, the topic pages and the API read these.

export const PREFIX_NAME_MAX = 32;
export const PREFIX_SLUG_MAX = 64;
/** The most prefixes one forum offers. */
export const FORUM_PREFIXES_MAX = 50;
/** Sent as the issue's `message` when a forum asks for a prefix and got none. */
export const PREFIX_REQUIRED = "prefix_required";

/** The color names a prefix may have: the AdminCP's presets, without the default. */
export const PREFIX_COLORS = COLOR_PRESETS.flatMap(preset =>
  preset.value ? [preset.id] : [],
);
export type PrefixColor = Exclude<
  (typeof COLOR_PRESETS)[number]["id"],
  "default"
>;

/** A prefix as its badge shows it. `name` has one entry per language. */
export const zodPrefixLabel = z.object({
  id: z.number(),
  name: z.array(z.object({ languageCode: z.string(), value: z.string() })),
  slug: z.string(),
  /** `emoji:🐛` or `icon:bug`. */
  icon: z.string().nullable(),
  /** The id of a color preset. */
  color: z.string().nullable(),
});
export type PrefixLabel = z.infer<typeof zodPrefixLabel>;

/** The prefix's name in the reader's language, or the first one it has. */
export const prefixName = (
  { name }: { name: MultiLangValue },
  locale: string,
): string => resolveLangValue(name, { locale });

/**
 * The prefixes a forum offers, in its own order, from its `prefixes` setting:
 * ids separated by commas.
 */
export const forumPrefixIds = (raw: unknown): number[] =>
  typeof raw === "string"
    ? [
        ...new Set(
          raw
            .split(",")
            .map(Number)
            .filter(id => Number.isSafeInteger(id) && id > 0),
        ),
      ]
    : [];

/** Stores {@link forumPrefixIds}; empty for none. */
export const formatForumPrefixIds = (ids: readonly number[]): string =>
  ids.join(",");

/** What the viewer may choose from, in one forum. */
export const zodForumPrefixes = z.object({
  forumId: z.number(),
  /** A new topic here needs a prefix. */
  required: z.boolean(),
  /** Every prefix the forum offers, in its order. */
  offered: z.array(z.number()),
  /** The ones this viewer may put on a topic. */
  usable: z.array(z.number()),
});

export const zodPrefixOptions = z.object({
  forums: z.array(zodForumPrefixes),
  prefixes: z.array(
    zodPrefixLabel.extend({
      /** Slugs it had before; links with them keep working. */
      aliases: z.array(z.string()),
    }),
  ),
});
export type PrefixOptions = z.infer<typeof zodPrefixOptions>;
