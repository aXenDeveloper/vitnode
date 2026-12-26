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

export const settingsSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)+$/)
    .max(100),
  icon: z.enum(badgeIcons),
  enabled: z.boolean(),
});

const messages = z
  .record(z.string().min(1), z.string().trim().min(1).max(300))
  .refine(map => Boolean(map.en));
export const definitionSchema = settingsSchema.omit({ enabled: true }).extend({
  title: messages,
  description: messages,
  goal: z.number().int().min(1).max(100),
});

export type Badge = z.infer<typeof definitionSchema>;
export const badgeSchema = definitionSchema.extend({ enabled: z.boolean() });
export const progressSchema = badgeSchema.extend({
  earnedAt: z.string().nullable(),
  count: z.number().int(),
});
export type MemberBadge = z.infer<typeof progressSchema>;
