import { z } from "zod";

import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";

const pluginId = manifest.id;

export const notificationsDeletedAllEvent = defineEvent({
  pluginId,
  name: "notifications.deleted_all",
  payload: z.object({ items: z.number().int() }),
});

export const notificationsEmailsCancelledEvent = defineEvent({
  pluginId,
  name: "notifications.emails_cancelled",
  payload: z.object({ count: z.number().int() }),
});

export const notificationsPausedEvent = defineEvent({
  pluginId,
  name: "notifications.paused",
  payload: z.object({}),
});

export const notificationsPreferencesResetEvent = defineEvent({
  pluginId,
  name: "notifications.preferences_reset",
  payload: z.object({ members: z.number().int() }),
});

const zodFollowDelivery = z.object({
  email: z.enum(["none", "immediate", "daily", "weekly"]),
  inApp: z.boolean(),
});

/**
 * A member started following a record or changed how a follow delivers -
 * with the Follow button (`auto: false`) or by replying with auto-follow on
 * (`auto: true`).
 */
export const notificationsFollowSavedEvent = defineEvent({
  pluginId,
  name: "notifications.follow_saved",
  payload: z.object({
    auto: z.boolean(),
    contentTypeId: z.string(),
    delivery: zodFollowDelivery,
    itemId: z.string(),
    userId: z.number().int(),
  }),
});

/** A member stopped following a record. */
export const notificationsUnfollowedEvent = defineEvent({
  pluginId,
  name: "notifications.unfollowed",
  payload: z.object({
    contentTypeId: z.string(),
    itemId: z.string(),
    userId: z.number().int(),
  }),
});

/** A member saved their account follow defaults. */
export const notificationsFollowPreferencesUpdatedEvent = defineEvent({
  pluginId,
  name: "notifications.follow_preferences_updated",
  payload: z.object({
    autoFollowOnReply: z.boolean(),
    defaultDelivery: zodFollowDelivery,
    userId: z.number().int(),
  }),
});

export const notificationsPreferencesUpdatedEvent = defineEvent({
  pluginId,
  name: "notifications.preferences_updated",
  payload: z.object({
    typeIds: z.array(z.string()),
    userId: z.number().int(),
  }),
});

export const notificationsReadAllEvent = defineEvent({
  pluginId,
  name: "notifications.read_all",
  payload: z.object({
    items: z.number().int(),
    members: z.number().int(),
  }),
});

export const notificationsResumedEvent = defineEvent({
  pluginId,
  name: "notifications.resumed",
  payload: z.object({ requeuedEvents: z.number().int() }),
});

export const notificationTypeUpdatedEvent = defineEvent({
  pluginId,
  name: "notifications.type.updated",
  payload: z.object({ typeId: z.string() }),
});

/** A member turned on push in a browser: `subscriptionId` is the stored subscription. */
export const notificationsPushSubscribedEvent = defineEvent({
  pluginId,
  name: "notifications.push_subscribed",
  payload: z.object({
    subscriptionId: z.number().int(),
    userId: z.number().int(),
  }),
});

/**
 * A push subscription was removed: turned off or removed by the member, its
 * device signed out, or dropped because the push service no longer accepts it.
 */
export const notificationsPushUnsubscribedEvent = defineEvent({
  pluginId,
  name: "notifications.push_unsubscribed",
  payload: z.object({
    subscriptionId: z.number().int(),
    userId: z.number().int(),
  }),
});

/** Every `notifications.*` event core defines. */
export const notificationEventDefinitions = [
  notificationsDeletedAllEvent,
  notificationsEmailsCancelledEvent,
  notificationsFollowPreferencesUpdatedEvent,
  notificationsFollowSavedEvent,
  notificationsPausedEvent,
  notificationsPreferencesResetEvent,
  notificationsPreferencesUpdatedEvent,
  notificationsPushSubscribedEvent,
  notificationsPushUnsubscribedEvent,
  notificationsReadAllEvent,
  notificationsResumedEvent,
  notificationsUnfollowedEvent,
  notificationTypeUpdatedEvent,
];
