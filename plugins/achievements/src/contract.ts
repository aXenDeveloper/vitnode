import { z } from "zod";

export const badgeIcons = [
  "medal",
  "heart",
  "star",
  "chart",
  "trophy",
  "rocket",
  "crown",
  "diamond",
] as const;
export type BadgeIcon = (typeof badgeIcons)[number];

export const DEFAULT_XP = 100;
export const MAX_XP = 10_000;
export const XP_PER_LEVEL = 300;
const xpValue = z.number().int().min(0).max(MAX_XP);

export const settingsSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)+$/)
    .max(100),
  icon: z.enum(badgeIcons),
  enabled: z.boolean(),
  xp: xpValue,
});

const messages = z
  .record(z.string().min(1), z.string().trim().min(1).max(300))
  .refine(map => Boolean(map.en));
export const definitionSchema = settingsSchema
  .omit({ enabled: true, xp: true })
  .extend({
    title: messages,
    description: messages,
    goal: z.number().int().min(1).max(100),
  });

export type Badge = z.infer<typeof definitionSchema>;
export const badgeSchema = definitionSchema.extend({
  enabled: z.boolean(),
  xp: xpValue,
});
export const progressSchema = badgeSchema.extend({
  earnedAt: z.string().nullable(),
  count: z.number().int(),
});
export type MemberBadge = z.infer<typeof progressSchema>;

export const collectionSchema = z.object({
  badges: z.array(progressSchema),
  xp: z.number().int().nonnegative(),
  level: z.number().int().positive(),
  levelXp: z.number().int().nonnegative(),
  nextLevelXp: z.number().int().positive(),
});
export type CollectionData = z.infer<typeof collectionSchema>;
