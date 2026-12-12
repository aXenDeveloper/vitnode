import type { NotificationTypePreference } from "@/database/notifications";
import type { NotificationEmailMode } from "@/lib/notifications/types";

import type { AnyNotificationTypeDefinition } from "./registry";

import { lessFrequentEmailMode } from "./follow";

export interface NotificationTypePolicy {
  allowEmail?: boolean;
  allowInApp?: boolean;
  allowPush?: boolean;
  email?: NotificationEmailMode;
  enabled?: boolean;
  inApp?: boolean;
  memberCanEdit?: boolean;
}

export interface NotificationGlobalSettings {
  paused: boolean;
}

export const NOTIFICATION_DIGEST_SCHEDULE = { hour: 8, weekday: 1 } as const;

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationGlobalSettings = {
  paused: false,
};

export interface NotificationWorkerSettings {
  emailBatchSize: number;
  emailConcurrency: number;
  fanoutBatchSize: number;
  retentionDays: number;
}

const NOTIFICATION_WORKER_LIMITS = {
  emailBatchSize: { default: 50, max: 500, min: 1 },
  emailConcurrency: { default: 4, max: 20, min: 1 },
  fanoutBatchSize: { default: 500, max: 5000, min: 10 },
  retentionDays: { default: 90, max: 3650, min: 1 },
} as const satisfies Record<
  keyof NotificationWorkerSettings,
  { default: number; max: number; min: number }
>;

export const resolveNotificationWorkerSettings = (
  config: Partial<NotificationWorkerSettings> = {},
): NotificationWorkerSettings => {
  const resolve = (key: keyof NotificationWorkerSettings) => {
    const { default: fallback, max, min } = NOTIFICATION_WORKER_LIMITS[key];
    const value = config[key];

    return typeof value === "number" && Number.isInteger(value)
      ? Math.min(max, Math.max(min, value))
      : fallback;
  };

  return {
    emailBatchSize: resolve("emailBatchSize"),
    emailConcurrency: resolve("emailConcurrency"),
    fanoutBatchSize: resolve("fanoutBatchSize"),
    retentionDays: resolve("retentionDays"),
  };
};

export interface NotificationChannels {
  email: NotificationEmailMode;
  inApp: boolean;
  push: boolean;
}

const OFF: NotificationChannels = { email: "none", inApp: false, push: false };

export const isNotificationInAppAvailable = ({
  definition,
  policy,
}: {
  definition: AnyNotificationTypeDefinition;
  policy?: NotificationTypePolicy;
}): boolean => !!definition.mandatory || policy?.allowInApp !== false;

/**
 * Whether a type may be sent as push: web push is configured on this
 * installation (`notifications.push` in the API config) and the AdminCP has
 * not turned push off for the type.
 */
export const isNotificationPushAvailable = ({
  policy,
  pushConfigured,
}: {
  policy?: NotificationTypePolicy;
  pushConfigured: boolean;
}): boolean => pushConfigured && policy?.allowPush !== false;

export const isNotificationLockedForMembers = ({
  definition,
  policy,
}: {
  definition: AnyNotificationTypeDefinition;
  policy?: NotificationTypePolicy;
}): boolean => !!definition.mandatory || policy?.memberCanEdit === false;

export const isNotificationEmailAvailable = ({
  definition,
  emailConfigured,
  policy,
}: {
  definition: AnyNotificationTypeDefinition;
  emailConfigured: boolean;
  policy?: NotificationTypePolicy;
}): boolean =>
  emailConfigured && !!definition.email && policy?.allowEmail !== false;

export const resolveNotificationChannels = ({
  definition,
  emailConfigured,
  policy,
  preference,
  pushConfigured,
}: {
  definition: AnyNotificationTypeDefinition;
  emailConfigured: boolean;
  policy?: NotificationTypePolicy;
  preference?: NotificationTypePreference;
  pushConfigured: boolean;
}): NotificationChannels => {
  if (policy?.enabled === false && !definition.mandatory) return OFF;

  const emailAvailable = isNotificationEmailAvailable({
    definition,
    emailConfigured,
    policy,
  });
  const defaultEmail = policy?.email ?? definition.defaults.email;

  const pushAvailable = isNotificationPushAvailable({ policy, pushConfigured });

  if (definition.mandatory) {
    return {
      email: emailAvailable ? defaultEmail : "none",
      inApp: true,
      push: pushAvailable,
    };
  }

  const choice = isNotificationLockedForMembers({ definition, policy })
    ? undefined
    : preference;

  return {
    email: emailAvailable ? (choice?.email ?? defaultEmail) : "none",
    inApp:
      isNotificationInAppAvailable({ definition, policy }) &&
      (choice?.inApp ?? policy?.inApp ?? definition.defaults.inApp),
    push: pushAvailable && (choice?.push ?? true),
  };
};

/** Why a recipient may hear about an event through a follow, from the type's `follow` hook. */
export interface NotificationFollowContext {
  /** The followed record. */
  contentTypeId: string;
  itemId: string;
  /** Every recipient got the event only because they follow. */
  only: boolean;
  /** When the event happened: only follows started before it count. */
  since: Date;
}

/** One member's active follow of the record in a {@link NotificationFollowContext}. */
export interface NotificationFollowRow {
  email: NotificationEmailMode;
  followedAt: Date;
  inApp: boolean;
}

/**
 * The channels a follow alone opens. AdminCP type enablement, channel
 * availability and the email adapter apply as they do to every notification.
 * A type the AdminCP locked for members restricts the follow: its in-app
 * setting can turn in-app off, and its email mode caps the follow's - a
 * follow never gets email more often than the locked mode. The member's own
 * opt-outs (Silent, in-app off) and the account email mute always hold.
 */
export const resolveFollowNotificationChannels = ({
  definition,
  emailConfigured,
  emailEnabled,
  follow,
  policy,
}: {
  definition: AnyNotificationTypeDefinition;
  emailConfigured: boolean;
  /** The account-wide follow email switch. */
  emailEnabled: boolean;
  follow: Pick<NotificationFollowRow, "email" | "inApp">;
  policy?: NotificationTypePolicy;
}): NotificationChannels => {
  if (policy?.enabled === false && !definition.mandatory) return OFF;

  const locked = isNotificationLockedForMembers({ definition, policy });
  const lockedEmail = policy?.email ?? definition.defaults.email;
  const inApp =
    follow.inApp &&
    isNotificationInAppAvailable({ definition, policy }) &&
    (!locked || (policy?.inApp ?? definition.defaults.inApp));
  const email =
    emailEnabled &&
    isNotificationEmailAvailable({ definition, emailConfigured, policy })
      ? locked
        ? lessFrequentEmailMode(follow.email, lockedEmail)
        : follow.email
      : "none";

  return { email, inApp, push: false };
};

/**
 * The one channel decision for a recipient of an event, used by fan-out,
 * digest planning and every email send, so they always agree.
 *
 * Without a follow context it is {@link resolveNotificationChannels}. With
 * one, a follow counts only when it is active and started before the event.
 * A follower-only event uses the follow alone; a direct event (a reply, the
 * root's author) keeps its own channels and a follow adds what they leave
 * out: in-app when either allows it, and the direct email mode unless it is
 * `"none"`, then the follow's.
 */
export const resolveRecipientNotificationChannels = ({
  definition,
  emailConfigured,
  follow,
  policy,
  preference,
  pushConfigured,
}: {
  definition: AnyNotificationTypeDefinition;
  emailConfigured: boolean;
  follow?: {
    context: NotificationFollowContext;
    emailEnabled: boolean;
    row: NotificationFollowRow | undefined;
  };
  policy?: NotificationTypePolicy;
  preference?: NotificationTypePreference;
  pushConfigured: boolean;
}): NotificationChannels => {
  if (!follow) {
    return resolveNotificationChannels({
      definition,
      emailConfigured,
      policy,
      preference,
      pushConfigured,
    });
  }

  const direct = follow.context.only
    ? OFF
    : resolveNotificationChannels({
        definition,
        emailConfigured,
        policy,
        preference,
        pushConfigured,
      });
  const { row } = follow;
  const followed =
    row && row.followedAt.getTime() <= follow.context.since.getTime()
      ? resolveFollowNotificationChannels({
          definition,
          emailConfigured,
          emailEnabled: follow.emailEnabled,
          follow: row,
          policy,
        })
      : OFF;

  return {
    email: direct.email === "none" ? followed.email : direct.email,
    inApp: direct.inApp || followed.inApp,
    push: direct.push,
  };
};
