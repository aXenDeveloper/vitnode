import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";

import type {
  NotificationEmailPresentation,
  NotificationPresentation,
  RegisteredNotificationType,
} from "@/lib/notifications/registry";
import type { NotificationSubject } from "@/lib/notifications/types";
import type { Translator } from "@/models/i18n";

import { core_files } from "@/database/files";
import {
  core_notification_events,
  core_notification_receipts,
} from "@/database/notifications";
import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import { describeError } from "@/lib/error-details";
import { parseStoredNotificationData } from "@/lib/notifications/registry";
import {
  plainNotificationText,
  safeNotificationTarget,
} from "@/lib/notifications/safe";
import { storageUrlOf } from "@/lib/storage-url";

import type { NotificationsContext } from "./shared";

import { getNotificationRegistry } from "./shared";

/**
 * The event columns every read path needs. `recipientIds` is left out on
 * purpose: it holds up to 100k ids (~400KB) and only fan-out reads it, one slice
 * at a time. `lastError` is write-only bookkeeping.
 */
export const notificationEventColumns = {
  actorId: core_notification_events.actorId,
  allowSelf: core_notification_events.allowSelf,
  completedAt: core_notification_events.completedAt,
  createdAt: core_notification_events.createdAt,
  data: core_notification_events.data,
  deliveredCount: core_notification_events.deliveredCount,
  groupKey: core_notification_events.groupKey,
  id: core_notification_events.id,
  idempotencyKey: core_notification_events.idempotencyKey,
  pluginId: core_notification_events.pluginId,
  recipientCursor: core_notification_events.recipientCursor,
  schemaVersion: core_notification_events.schemaVersion,
  status: core_notification_events.status,
  subjectId: core_notification_events.subjectId,
  subjectType: core_notification_events.subjectType,
  type: core_notification_events.type,
};

export type NotificationEventRow = Omit<
  typeof core_notification_events.$inferSelect,
  "lastError" | "recipientIds"
>;

export interface NotificationActor {
  avatarColor: string;
  avatarUrl: null | string;
  id: number;
  name: string;
  nameCode: string;
  /** The primary role's name color and prefix icon, for `UserFormat`. */
  role: { color: null | string; prefix: null | string };
}

interface ActorSummary {
  actorCount: number;
  actors: NotificationActor[];
}

const ACTOR_PREVIEW_LIMIT = 3;

export const loadActors = async (
  c: NotificationsContext,
  ids: number[],
): Promise<Map<number, NotificationActor>> => {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();

  const rows = await c
    .get("db")
    .select({
      avatarColor: core_users.avatarColor,
      avatarKey: core_files.key,
      id: core_users.id,
      name: core_users.name,
      nameCode: core_users.nameCode,
      roleColor: core_roles.color,
      rolePrefix: core_roles.prefix,
    })
    .from(core_users)
    .leftJoin(core_roles, eq(core_roles.id, core_users.roleId))
    .leftJoin(core_files, eq(core_files.id, core_users.avatarId))
    .where(inArray(core_users.id, unique));

  return new Map(
    rows.map(({ avatarKey, roleColor, rolePrefix, ...row }) => [
      row.id,
      {
        ...row,
        avatarUrl: storageUrlOf(c, avatarKey),
        role: { color: roleColor, prefix: rolePrefix },
      },
    ]),
  );
};

export const loadActorSummaries = async (
  c: NotificationsContext,
  notificationIds: number[],
): Promise<Map<number, ActorSummary>> => {
  if (notificationIds.length === 0) return new Map();

  const rows = await c
    .get("db")
    .select({
      actorId: core_notification_events.actorId,
      notificationId: core_notification_receipts.notificationId,
      seq: sql<number>`max(${core_notification_receipts.seq})`.mapWith(Number),
    })
    .from(core_notification_receipts)
    .innerJoin(
      core_notification_events,
      eq(core_notification_events.id, core_notification_receipts.eventId),
    )
    .where(
      and(
        inArray(core_notification_receipts.notificationId, notificationIds),
        isNotNull(core_notification_events.actorId),
      ),
    )
    .groupBy(
      core_notification_receipts.notificationId,
      core_notification_events.actorId,
    );

  const byItem = new Map<number, { actorId: number; seq: number }[]>();
  for (const row of rows) {
    if (row.notificationId === null || row.actorId === null) continue;
    const bucket = byItem.get(row.notificationId);
    if (bucket) bucket.push({ actorId: row.actorId, seq: row.seq });
    else
      byItem.set(row.notificationId, [{ actorId: row.actorId, seq: row.seq }]);
  }

  const previewIds = [...byItem.values()].flatMap(list =>
    list
      .sort((a, b) => b.seq - a.seq)
      .slice(0, ACTOR_PREVIEW_LIMIT)
      .map(entry => entry.actorId),
  );
  const actors = await loadActors(c, previewIds);

  return new Map(
    [...byItem].map(([notificationId, list]) => [
      notificationId,
      {
        actorCount: list.length,
        actors: list
          .slice(0, ACTOR_PREVIEW_LIMIT)
          .map(entry => actors.get(entry.actorId))
          .filter(actor => actor !== undefined),
      },
    ]),
  );
};

const subjectOf = (
  row: Pick<NotificationEventRow, "subjectId" | "subjectType">,
): NotificationSubject | null =>
  row.subjectType && row.subjectId
    ? { id: row.subjectId, type: row.subjectType }
    : null;

export const checkNotificationAccess = async ({
  c,
  data,
  event,
  hasActor = event.actorId !== null,
  registered,
  userIds,
}: {
  c: NotificationsContext;
  data: unknown;
  event: NotificationEventRow;
  /** Whether anyone who caused it still has an account; defaults to the event's own actor. */
  hasActor?: boolean;
  registered: RegisteredNotificationType;
  userIds: number[];
}): Promise<Set<number>> => {
  const { access, requiresActor } = registered.definition;
  if (requiresActor && !hasActor) return new Set();
  if (!access) return new Set(userIds);

  return new Set(await access({ c, data, subject: subjectOf(event), userIds }));
};

interface ResolvedEvent {
  data: unknown;
  registered: RegisteredNotificationType;
}

export const resolveEvent = (
  c: NotificationsContext,
  event: NotificationEventRow,
): null | ResolvedEvent => {
  const registered = getNotificationRegistry(c).get(event.type);
  if (registered?.pluginId !== event.pluginId) return null;

  const data = parseStoredNotificationData(
    registered.definition,
    event.data,
    event.schemaVersion,
  );

  return data === null ? null : { data, registered };
};

interface PresentArgs {
  actors: ActorSummary;
  data: unknown;
  event: NotificationEventRow;
  eventCount: number;
  locale: string;
  registered: RegisteredNotificationType;
  t: Translator;
}

const presentArgs = ({
  actors,
  data,
  event,
  eventCount,
  locale,
  t,
}: PresentArgs) => ({
  actorCount: actors.actorCount,
  actors: actors.actors.map(actor => ({ id: actor.id, name: actor.name })),
  data,
  eventCount,
  locale,
  subject: subjectOf(event),
  t,
});

export const presentNotification = (
  c: NotificationsContext,
  args: PresentArgs,
): (NotificationPresentation & { target: null | string }) | null => {
  try {
    const presented = args.registered.definition.present(presentArgs(args));
    const title = plainNotificationText(presented.title);
    if (!title) return null;

    return {
      body: plainNotificationText(presented.body) || undefined,
      target: safeNotificationTarget(presented.target),
      title,
    };
  } catch (error) {
    void c
      .get("log")
      .error(
        `[Notifications] "${args.registered.definition.id}" failed to render: ${describeError(error)}`,
      );

    return null;
  }
};

export const presentNotificationEmail = (
  c: NotificationsContext,
  args: PresentArgs,
): (NotificationEmailPresentation & { target: null | string }) | null => {
  const inApp = presentNotification(c, args);
  if (!inApp) return null;

  const { email } = args.registered.definition;
  if (typeof email !== "function") {
    return {
      body: inApp.body,
      subject: inApp.title,
      target: inApp.target,
      title: inApp.title,
    };
  }

  try {
    const presented = email(presentArgs(args));

    return {
      actionLabel: plainNotificationText(presented.actionLabel) || undefined,
      body: plainNotificationText(presented.body) || undefined,
      subject: plainNotificationText(presented.subject) || inApp.title,
      target: inApp.target,
      title: plainNotificationText(presented.title) || inApp.title,
    };
  } catch {
    return {
      body: inApp.body,
      subject: inApp.title,
      target: inApp.target,
      title: inApp.title,
    };
  }
};

export const createTranslatorCache = (c: NotificationsContext) => {
  const cache = new Map<string, Promise<Translator>>();

  return async (language: null | string | undefined) => {
    const locale = c.get("i18n").resolveSupportedLocale(language ?? undefined);
    let translator = cache.get(locale);
    if (!translator) {
      translator = c.get("i18n").getTranslator(locale);
      cache.set(locale, translator);
    }

    return { locale, t: await translator };
  };
};
