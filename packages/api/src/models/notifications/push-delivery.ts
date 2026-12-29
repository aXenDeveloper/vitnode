import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";

import type { PushSendOutcome, PushUrgency } from "@/lib/push/send";

import {
  core_notification_events,
  core_notification_receipts,
  core_notification_user_state,
  core_notifications,
} from "@/database/notifications";
import { core_push_subscriptions } from "@/database/push-subscriptions";
import { core_sessions } from "@/database/sessions";
import { core_users } from "@/database/users";
import { sanitizeDeliveryError } from "@/lib/notifications/safe";
import { MAX_PUSH_PAYLOAD_BYTES } from "@/lib/push/encrypt";
import {
  createPushAuthorizer,
  pushTopicOf,
  sendWebPush,
} from "@/lib/push/send";
import { runWithConcurrency } from "@/lib/run-with-concurrency";
import { resolveSiteIdentity } from "@/lib/site-settings";
import { loadPublicSiteSettings } from "@/lib/site-settings.server";

import type { NotificationsContext } from "./shared";

import { deletePushSubscriptions, loadVapidKeys } from "./push";
import {
  checkNotificationAccess,
  createTranslatorCache,
  loadActors,
  loadActorSummaries,
  notificationEventColumns,
  presentNotification,
  resolveEvent,
} from "./render";
import { isPushConfigured, loadNotificationSettings } from "./shared";

/** Failed sends in a row after which a subscription is deleted. */
const PUSH_MAX_CONSECUTIVE_FAILURES = 20;
/** How long a push service keeps a message for an offline device. */
const PUSH_TTL_SECONDS = 24 * 60 * 60;
const SUBSCRIPTIONS_PER_PAGE = 500;
/** Push services answered in parallel by one task run. */
const SEND_CONCURRENCY = 10;
const MAX_TITLE_LENGTH = 200;
const MAX_BODY_LENGTH = 600;

/**
 * What the service worker receives, as JSON. `url` is a path on the site;
 * `notificationId` is set when the notification is in the member's list.
 */
export interface PushMessage {
  body?: string;
  notificationId?: number;
  tag?: string;
  title: string;
  url: string;
  v: 1;
}

interface SubscriptionRow {
  auth: string;
  endpoint: string;
  id: number;
  p256dh: string;
  userId: number;
}

interface OutgoingPush {
  message: PushMessage;
  subscription: SubscriptionRow;
  topic?: string;
  urgency: PushUrgency;
}

const shorten = (value: string, max: number): string =>
  value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;

/** The JSON body, within what fits an encrypted push message. */
const serializePushMessage = (message: PushMessage): string => {
  const full = JSON.stringify({
    ...message,
    ...(message.body ? { body: shorten(message.body, MAX_BODY_LENGTH) } : {}),
    title: shorten(message.title, MAX_TITLE_LENGTH),
  });
  if (new TextEncoder().encode(full).byteLength <= MAX_PUSH_PAYLOAD_BYTES) {
    return full;
  }

  return JSON.stringify({
    ...message,
    body: undefined,
    title: shorten(message.title, MAX_TITLE_LENGTH),
    url: message.url.length > 1000 ? "/" : message.url,
  });
};

/** Only devices that still hold a session of the member get push. */
const signedInOnDevice = () =>
  sql`exists (select 1 from ${core_sessions} where ${core_sessions.userId} = ${core_push_subscriptions.userId} and ${core_sessions.deviceId} = ${core_push_subscriptions.deviceId} and ${core_sessions.expiresAt} > now())`;

const subscriptionColumns = {
  auth: core_push_subscriptions.auth,
  endpoint: core_push_subscriptions.endpoint,
  id: core_push_subscriptions.id,
  p256dh: core_push_subscriptions.p256dh,
  userId: core_push_subscriptions.userId,
};

export interface PushSendSummary {
  /** Subscriptions deleted: expired, revoked or failing for too long. */
  removed: number;
  /** Subscriptions that failed temporarily and may be tried again. */
  retry: number[];
  sent: number;
}

/**
 * Sends each message and records the result on its subscription: success
 * resets the failure count, `404`/`410` deletes the subscription, any other
 * failure counts towards {@link PUSH_MAX_CONSECUTIVE_FAILURES}.
 */
const sendPushMessages = async (
  c: NotificationsContext,
  outgoing: OutgoingPush[],
): Promise<PushSendSummary> => {
  const summary: PushSendSummary = { removed: 0, retry: [], sent: 0 };
  const push = c.get("core").notificationPush;
  if (!push || outgoing.length === 0) return summary;

  const authorization = createPushAuthorizer({
    keys: await loadVapidKeys(c),
    subject: push.subject,
  });
  const outcomes = new Map<number, PushSendOutcome>();
  const rejections = new Set<string>();
  await runWithConcurrency(
    outgoing,
    SEND_CONCURRENCY,
    async ({ message, subscription, topic, urgency }) => {
      const outcome = await sendWebPush({
        authorization,
        payload: serializePushMessage(message),
        target: {
          endpoint: subscription.endpoint,
          keys: { auth: subscription.auth, p256dh: subscription.p256dh },
        },
        topic,
        ttlSeconds: PUSH_TTL_SECONDS,
        urgency,
      }).catch((error: unknown): PushSendOutcome => {
        rejections.add(sanitizeDeliveryError(error));

        return { status: 0, type: "rejected" };
      });
      if (outcome.type === "rejected" && outcome.status > 0) {
        rejections.add(`the push service answered ${outcome.status}`);
      }
      outcomes.set(subscription.id, outcome);
    },
  );

  const idsOf = (type: PushSendOutcome["type"]) =>
    [...outcomes].filter(([, o]) => o.type === type).map(([id]) => id);
  const sent = idsOf("sent");
  const gone = idsOf("gone");
  const failed = [...idsOf("retry"), ...idsOf("rejected")];
  const db = c.get("db");

  if (sent.length > 0) {
    await db
      .update(core_push_subscriptions)
      .set({ consecutiveFailures: 0, lastSuccessAt: new Date() })
      .where(inArray(core_push_subscriptions.id, sent));
  }
  let exhausted = new Set<number>();
  if (failed.length > 0) {
    const counted = await db
      .update(core_push_subscriptions)
      .set({
        consecutiveFailures: sql`${core_push_subscriptions.consecutiveFailures} + 1`,
      })
      .where(inArray(core_push_subscriptions.id, failed))
      .returning({
        failures: core_push_subscriptions.consecutiveFailures,
        id: core_push_subscriptions.id,
      });
    exhausted = new Set(
      counted
        .filter(row => row.failures >= PUSH_MAX_CONSECUTIVE_FAILURES)
        .map(row => row.id),
    );
  }

  summary.removed = await deletePushSubscriptions(c, {
    ids: [...gone, ...exhausted],
  });
  summary.sent = sent.length;
  summary.retry = idsOf("retry").filter(id => !exhausted.has(id));
  const rejected = idsOf("rejected");
  if (rejected.length > 0) {
    void c
      .get("log")
      .warn(
        `[Notifications] ${rejected.length} push message(s) were not sent: ${[...rejections].join("; ")}`,
      );
  }

  return summary;
};

/** Which subscriptions one run of the push task covers. */
export type NotificationPushTarget =
  | { subscriptionIds: number[] }
  | { userIds: number[] };

/**
 * Sends one notification event as push to the given members' (or
 * subscriptions') signed-in browsers, in their language. A member who already
 * read the notification gets nothing, and neither does one who may no longer see
 * what it is about; with **Show content in push** off the message carries a
 * generic title and no body. Grouped events share a tag and topic, so a newer
 * one replaces the older on the device. Returns the subscriptions to try again.
 */
export const sendNotificationPush = async (
  c: NotificationsContext,
  { eventId, target }: { eventId: number; target: NotificationPushTarget },
): Promise<number[]> => {
  if (!isPushConfigured(c)) return [];
  const db = c.get("db");
  if ((await loadNotificationSettings(db)).global.paused) return [];

  const [event] = await db
    .select(notificationEventColumns)
    .from(core_notification_events)
    .where(eq(core_notification_events.id, eventId))
    .limit(1);
  const resolved = event ? resolveEvent(c, event) : null;
  if (!event || !resolved) return [];

  const { definition } = resolved.registered;
  const groupKey = event.groupKey ?? `event:${event.id}`;
  const tag = `${event.type}:${groupKey}`;
  const topic = await pushTopicOf(tag);
  const urgency: PushUrgency = definition.mandatory ? "high" : "normal";
  const translator = createTranslatorCache(c);
  const settings = await loadPublicSiteSettings(c).catch(() => null);
  const retry: number[] = [];

  let cursor = 0;
  for (;;) {
    const subscriptions: SubscriptionRow[] = await db
      .select(subscriptionColumns)
      .from(core_push_subscriptions)
      .where(
        and(
          "userIds" in target
            ? inArray(core_push_subscriptions.userId, target.userIds)
            : inArray(core_push_subscriptions.id, target.subscriptionIds),
          gt(core_push_subscriptions.id, cursor),
          signedInOnDevice(),
        ),
      )
      .orderBy(asc(core_push_subscriptions.id))
      .limit(SUBSCRIPTIONS_PER_PAGE);
    if (subscriptions.length === 0) break;
    cursor = subscriptions[subscriptions.length - 1].id;

    const userIds = [...new Set(subscriptions.map(row => row.userId))];
    const recipients = await db
      .select({
        activitySeq: core_notifications.activitySeq,
        archivedAt: core_notifications.archivedAt,
        eventCount: core_notifications.eventCount,
        language: core_users.language,
        notificationId: core_notification_receipts.notificationId,
        pushPreviews: core_notification_user_state.pushPreviews,
        readSeq: core_notifications.readSeq,
        userId: core_users.id,
      })
      .from(core_users)
      .innerJoin(
        core_notification_receipts,
        and(
          eq(core_notification_receipts.userId, core_users.id),
          eq(core_notification_receipts.eventId, event.id),
        ),
      )
      .leftJoin(
        core_notifications,
        eq(core_notifications.id, core_notification_receipts.notificationId),
      )
      .leftJoin(
        core_notification_user_state,
        eq(core_notification_user_state.userId, core_users.id),
      )
      .where(inArray(core_users.id, userIds));

    const listed = recipients
      .map(row => row.notificationId)
      .filter(id => id !== null);
    const [allowed, summaries, actors] = await Promise.all([
      checkNotificationAccess({
        c,
        data: resolved.data,
        event,
        registered: resolved.registered,
        userIds: recipients.map(row => row.userId),
      }).catch((error: unknown) => {
        void c
          .get("log")
          .warn(
            `[Notifications] The access check of "${event.type}" failed before a push: ${sanitizeDeliveryError(error)}`,
          );

        return null;
      }),
      loadActorSummaries(c, listed),
      loadActors(c, event.actorId === null ? [] : [event.actorId]),
    ]);
    if (!allowed) {
      // Unknown is not allowed. Only this page is tried again: throwing would
      // send the pages before it a second time.
      retry.push(...subscriptions.map(row => row.id));
      if (subscriptions.length < SUBSCRIPTIONS_PER_PAGE) break;
      continue;
    }
    const eventActor =
      event.actorId === null ? undefined : actors.get(event.actorId);

    const entries = await Promise.all(
      recipients.map(async (row): Promise<[number, PushMessage] | null> => {
        const read =
          row.notificationId !== null &&
          (row.archivedAt !== null ||
            (row.readSeq ?? 0) >= (row.activitySeq ?? 0));
        if (read || !allowed.has(row.userId)) return null;

        const { locale, t } = await translator(row.language);
        const presented = presentNotification(c, {
          actors: (row.notificationId === null
            ? undefined
            : summaries.get(row.notificationId)) ?? {
            actorCount: eventActor ? 1 : 0,
            actors: eventActor ? [eventActor] : [],
          },
          data: resolved.data,
          event,
          eventCount: row.eventCount ?? 1,
          locale,
          registered: resolved.registered,
          t,
        });
        if (!presented) return null;

        const notificationId = row.notificationId ?? undefined;
        const url = new URL(presented.target ?? "/", "https://push.invalid");
        if (notificationId !== undefined) {
          url.searchParams.set("notification", String(notificationId));
        }
        const path = `${url.pathname}${url.search}${url.hash}`;
        const site = resolveSiteIdentity(c.get("core").metadata, settings, {
          defaultLocale: c.get("i18n").defaultLocale,
          locale,
        }).shortTitle;

        const content =
          row.pushPreviews === false
            ? { title: t("core.notifications.push.private_title", { site }) }
            : { body: presented.body, title: presented.title };

        return [
          row.userId,
          { ...content, notificationId, tag, url: path, v: 1 },
        ];
      }),
    );
    const messages = new Map(entries.filter(entry => entry !== null));

    const summary = await sendPushMessages(
      c,
      subscriptions.flatMap(subscription => {
        const message = messages.get(subscription.userId);

        return message ? [{ message, subscription, topic, urgency }] : [];
      }),
    );
    retry.push(...summary.retry);

    if (subscriptions.length < SUBSCRIPTIONS_PER_PAGE) break;
  }

  return retry;
};

/**
 * Sends "Push works on this device" to the member's subscriptions on one
 * device, in their language, right away.
 */
export const sendTestPush = async (
  c: NotificationsContext,
  {
    deviceId,
    language,
    userId,
  }: { deviceId: number; language?: string; userId: number },
): Promise<PushSendSummary & { subscriptions: number }> => {
  const [subscriptions, { t }] = await Promise.all([
    c
      .get("db")
      .select(subscriptionColumns)
      .from(core_push_subscriptions)
      .where(
        and(
          eq(core_push_subscriptions.userId, userId),
          eq(core_push_subscriptions.deviceId, deviceId),
        ),
      ),
    createTranslatorCache(c)(language),
  ]);
  const message: PushMessage = {
    body: t("core.notifications.push.test_body"),
    tag: "core.push_test",
    title: t("core.notifications.push.test_title"),
    url: "/settings/notifications",
    v: 1,
  };
  const summary = await sendPushMessages(
    c,
    subscriptions.map(subscription => ({
      message,
      subscription,
      urgency: "high",
    })),
  );

  return { ...summary, subscriptions: subscriptions.length };
};
