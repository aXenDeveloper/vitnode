import { z } from "@hono/zod-openapi";

import { SPAM_ACTIONS, SPAM_TRUST_LIMITS } from "@/lib/moderation/spam/const";

export const spamSettingsBody = z.object({
  checkContent: z.boolean(),
  checkSignUps: z.boolean(),
  minAccountAgeHours: z
    .number()
    .int()
    .min(0)
    .max(SPAM_TRUST_LIMITS.maxAccountAgeHours),
  minApprovedPosts: z
    .number()
    .int()
    .min(0)
    .max(SPAM_TRUST_LIMITS.maxApprovedPosts),
  onSpam: z.enum(SPAM_ACTIONS),
});

export const spamStatusSchema = z.object({
  adapter: z.object({
    configured: z.boolean(),
    /** The service reports moderators' decisions back (`report`). */
    learns: z.boolean(),
    name: z.string().nullable(),
  }),
  lastError: z.object({ at: z.date(), message: z.string() }).nullable(),
  settings: spamSettingsBody,
  /** Submissions the spam service flagged in the last 30 days. */
  stats: z.object({
    approved: z.number(),
    caught: z.number(),
    pending: z.number(),
    rejected: z.number(),
  }),
});
