import { z } from "zod";

import type { NotificationEmailMode } from "./types";

import { NOTIFICATION_EMAIL_MODES } from "./types";

/**
 * How one follow delivers: in the app, by email, both or neither (Silent).
 * Shared by the follow routes, account settings and the React follow menu.
 * Browser-safe.
 */
export const followDeliverySchema = z.object({
  email: z.enum(NOTIFICATION_EMAIL_MODES),
  inApp: z.boolean(),
});

/** A member's account-wide follow defaults. Browser-safe. */
export const followPreferencesSchema = z.object({
  autoFollowOnReply: z.boolean(),
  defaultDelivery: followDeliverySchema,
});

/** What `GET /notifications/follow-preferences` returns. Browser-safe. */
export const followPreferencesViewSchema = followPreferencesSchema.extend({
  /** `false` while the account-wide Email notifications switch mutes follow email. */
  followEmailEnabled: z.boolean(),
});

export type FollowDelivery = z.infer<typeof followDeliverySchema>;
export type FollowPreferences = z.infer<typeof followPreferencesSchema>;
export type FollowPreferencesView = z.infer<typeof followPreferencesViewSchema>;

/** The defaults of an account that never changed its follow settings. */
export const DEFAULT_FOLLOW_PREFERENCES: FollowPreferences = {
  autoFollowOnReply: false,
  defaultDelivery: { email: "none", inApp: true },
};

const isEmailMode = (value: unknown): value is NotificationEmailMode =>
  typeof value === "string" &&
  (NOTIFICATION_EMAIL_MODES as readonly string[]).includes(value);

/**
 * Reads stored follow settings with the defaults filled in, so a member with
 * no state row and one with a partial row read the same way.
 */
export const resolveFollowPreferences = (
  stored:
    | null
    | undefined
    | {
        autoFollowOnReply?: unknown;
        defaultDelivery?: null | { email?: unknown; inApp?: unknown };
        emailEnabled?: unknown;
      },
): FollowPreferencesView => ({
  autoFollowOnReply:
    typeof stored?.autoFollowOnReply === "boolean"
      ? stored.autoFollowOnReply
      : DEFAULT_FOLLOW_PREFERENCES.autoFollowOnReply,
  defaultDelivery: {
    email: isEmailMode(stored?.defaultDelivery?.email)
      ? stored.defaultDelivery.email
      : DEFAULT_FOLLOW_PREFERENCES.defaultDelivery.email,
    inApp:
      typeof stored?.defaultDelivery?.inApp === "boolean"
        ? stored.defaultDelivery.inApp
        : DEFAULT_FOLLOW_PREFERENCES.defaultDelivery.inApp,
  },
  followEmailEnabled:
    typeof stored?.emailEnabled === "boolean" ? stored.emailEnabled : true,
});

/** Least to most frequent; a policy may lower a follow's email, never raise it. */
const EMAIL_FREQUENCY: Record<NotificationEmailMode, number> = {
  none: 0,
  weekly: 1,
  daily: 2,
  immediate: 3,
};

/** The less frequent of two email modes. */
export const lessFrequentEmailMode = (
  a: NotificationEmailMode,
  b: NotificationEmailMode,
): NotificationEmailMode => (EMAIL_FREQUENCY[a] <= EMAIL_FREQUENCY[b] ? a : b);
