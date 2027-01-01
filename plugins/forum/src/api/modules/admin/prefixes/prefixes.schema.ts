import { z } from "@hono/zod-openapi";
import {
  EMOJI_ICON_MAX_LENGTH,
  parseEmojiIcon,
} from "@vitnode/api/lib/emoji-icon";

import {
  PREFIX_COLORS,
  PREFIX_NAME_MAX,
  zodPrefixLabel,
} from "@/content/prefix";

export const zodPrefixId = z.object({
  id: z.coerce.number().int().positive().openapi({ example: 1 }),
});

/** What staff set on a prefix. `forumIds` is the whole list of its forums. */
export const zodPrefixBody = z.object({
  color: z
    .string()
    .refine(color => PREFIX_COLORS.some(id => id === color))
    .nullable(),
  forumIds: z.array(z.number().int().positive()).max(1000),
  icon: z
    .string()
    .max(EMOJI_ICON_MAX_LENGTH)
    .refine(icon => parseEmojiIcon(icon) !== undefined)
    .nullable(),
  /** The site's default language first: links are made from it. */
  name: z
    .array(
      z.object({
        languageCode: z.string().min(1).max(32),
        value: z
          .string()
          .trim()
          .min(1)
          .max(PREFIX_NAME_MAX)
          .refine(value => !/\p{Cc}/u.test(value)),
      }),
    )
    .min(1)
    .max(100),
  roleIds: z.array(z.number().int().positive()).min(1).max(100).nullable(),
});

export const zodPrefixListQuery = z.object({
  /** Comma-separated; a prefix matches when any of them offers it. */
  forumIds: z
    .string()
    .max(10_000)
    .regex(/^\d{1,15}(?:,\d{1,15})*$/)
    .optional(),
  order: z.enum(["asc", "desc"]).default("desc"),
  orderBy: z.enum(["name", "topics", "updatedAt"]).default("updatedAt"),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(PREFIX_NAME_MAX).optional(),
});

const zodForum = z.object({
  color: z.string().nullable(),
  icon: z.string().nullable(),
  id: z.number(),
  name: z.string(),
  slug: z.string(),
});

export const zodAdminPrefix = zodPrefixLabel.extend({
  aliases: z.array(z.string()),
  forums: z.array(zodForum),
  /** Roles that may choose it; `null` for everyone. */
  roles: z
    .array(
      z.object({
        color: z.string().nullable(),
        id: z.number(),
        name: z.array(z.object({ languageCode: z.string(), name: z.string() })),
        prefix: z.string().nullable(),
      }),
    )
    .nullable(),
  topics: z.number(),
  updatedAt: z.string(),
});

export const zodPrefixPage = z.object({
  page: z.number(),
  pageSize: z.number(),
  prefixes: z.array(zodAdminPrefix),
  total: z.number(),
});

/** What the forum and merge pickers list. */
export const zodPrefixChoicesList = z.object({
  prefixes: z.array(zodPrefixLabel),
});

export const zodPrefixForums = z.object({
  forums: z.array(
    zodForum.extend({
      /** A forum that only links elsewhere takes no topics. */
      isLink: z.boolean(),
      parentId: z.number().nullable(),
      position: z.number(),
    }),
  ),
});

export const zodPrefixError = z.object({
  code: z.enum(["duplicate", "forum_full", "not_found"]),
});
