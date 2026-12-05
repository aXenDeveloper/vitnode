import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, asc, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";

import type { EnvVitNode } from "../../../middlewares/global.middleware";
import type { ContentNotificationIntent } from "../../../modules/content/tasks/content-notifications.task";
import type { AnyContentTypeDefinition } from "../../types";
import type {
  ContentApprovalPendingNotificationData,
  ContentContainerPublicationNotificationData,
  ContentModerationDecision,
  ContentNotificationRuntimeContext,
  ContentThreadNotificationData,
} from "./define";
import type { RegisteredContentNotificationRule } from "./registry";

import { core_content_containers } from "../../../database/content-containers";
import { core_content_follows } from "../../../database/content-follows";
import { core_content_submissions } from "../../../database/content-submissions";
import { core_notification_events } from "../../../database/notifications";
import { detachNotificationEvents } from "../../../models/notifications/inbox";
import { contentNotificationIntentSchema } from "../../../modules/content/tasks/content-notifications.task";
import {
  CONTENT_SUBMISSION_REVIEWER_LIMIT,
  findContentSubmissionReviewers,
  loadContentSubmissionReviewScope,
} from "../../approvals/server/reviewers";
import { contentIdFromKey } from "../../ids";
import { contentDefinitionOf, findContentModel } from "../model";
import { isContentBaseRowPublic } from "../visibility";
import { readContentNotificationRow } from "./access";
import { contentNotificationText } from "./define";
import {
  contentApprovalPendingKey,
  contentNotificationRegistryOf,
  dispatchContentNotificationIntent,
} from "./intents";

export const CONTENT_NOTIFICATIONS_LOG_PREFIX = "[content-notifications]";

type Row = Record<string, unknown>;

/** What one intent came to - for logs and tests. */
export type ContentNotificationOutcome =
  | { published: number; status: "processed" }
  | {
      reason:
        | "gone"
        | "invalid"
        | "no_rules"
        | "not_public"
        | "stale_decision"
        | "stale_submission"
        | "unregistered";
      status: "skipped";
    }
  | { removed: number; status: "cleaned"; updated: number };

interface Publication {
  actorId: null | number;
  allowSelf: boolean;
  data: unknown;
  idempotencyKey: string;
  recipients: number[];
  subject?: { id: string; type: string };
  type: string;
}

const userIdOf = (value: unknown): null | number =>
  typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : null;

const keyOf = (value: unknown): null | string =>
  typeof value === "number" || typeof value === "string" ? String(value) : null;

const titleFieldOf = (
  definition: AnyContentTypeDefinition | null,
  row: null | Row,
): string =>
  definition?.admin.titleField && row
    ? contentNotificationText(row[definition.admin.titleField])
    : "";

const recipientsFrom = (
  ids: readonly (null | number | undefined)[],
  exclude: readonly (null | number)[],
): number[] => {
  const excluded = new Set(exclude);

  return [
    ...new Set(
      ids
        .map(userIdOf)
        .filter((id): id is number => id !== null && !excluded.has(id)),
    ),
  ];
};

const warn = async (c: Context<EnvVitNode>, message: string) => {
  await c.get("log").warn(`${CONTENT_NOTIFICATIONS_LOG_PREFIX} ${message}`);
};

type ThreadReplyRule = Extract<
  RegisteredContentNotificationRule["rule"],
  { kind: "threadReply" }
>;

/**
 * The direct recipients of a comment: the parent's author hears a reply, the
 * root's author a comment. The comment's author and whoever published it hear
 * neither. The same for the reply event and every follower page, so a member
 * is never notified both ways.
 */
const threadRecipients = (
  entry: ThreadReplyRule,
  {
    actorId,
    content,
    parent,
    root,
  }: { actorId: null | number; content: Row; parent: null | Row; root: Row },
) => {
  const author = userIdOf(content[entry.authorField]);
  const exclude = [author, actorId];
  const parentAuthor =
    entry.parentAuthor && parent ? userIdOf(parent[entry.authorField]) : null;
  const rootAuthor = entry.rootAuthorField
    ? userIdOf(root[entry.rootAuthorField])
    : null;
  const reply = recipientsFrom([parentAuthor], exclude);
  // A member who qualifies both ways gets the reply only.
  const comment = recipientsFrom([rootAuthor], [...exclude, ...reply]);

  return {
    author,
    comment,
    exclude: [...exclude, ...reply, ...comment],
    reply,
  };
};

const threadData = (
  entry: ThreadReplyRule,
  {
    content,
    contentTypeId,
    followSince,
    parent,
    root,
    rootDefinition,
  }: {
    content: Row;
    contentTypeId: string;
    followSince: null | string;
    parent: null | Row;
    root: Row;
    rootDefinition: AnyContentTypeDefinition | null;
  },
): Omit<ContentThreadNotificationData, "relation"> => ({
  contentId: String(content.id),
  contentTypeId,
  ...(entry.rootFollowers && followSince ? { followSince } : {}),
  parentId: parent ? String(parent.id) : null,
  rootId: String(root.id),
  target: entry.target({ content, parent, root }),
  title: contentNotificationText(
    entry.title
      ? entry.title({ content, root })
      : titleFieldOf(rootDefinition, root),
  ),
});

const threadPublications = (
  entry: ThreadReplyRule,
  {
    actorId,
    content,
    contentTypeId,
    followSince,
    parent,
    root,
    rootDefinition,
  }: {
    actorId: null | number;
    content: Row;
    contentTypeId: string;
    followSince: null | string;
    parent: null | Row;
    root: null | Row;
    rootDefinition: AnyContentTypeDefinition | null;
  },
): Publication[] => {
  if (!root) return [];
  const itemKey = String(content.id);
  const { author, comment, reply } = threadRecipients(entry, {
    actorId,
    content,
    parent,
    root,
  });
  // With `followSince`, core adds each recipient's follow of the root to the
  // channels their preferences give them.
  const base = threadData(entry, {
    content,
    contentTypeId,
    followSince,
    parent,
    root,
    rootDefinition,
  });

  return (
    [
      ["reply", reply],
      ["comment", comment],
    ] as const
  )
    .filter(([, recipients]) => recipients.length > 0)
    .map(([relation, recipients]) => ({
      // The comment's author is who the item shows - not the moderator who
      // approved it.
      actorId: author,
      allowSelf: false,
      data: { ...base, relation } satisfies ContentThreadNotificationData,
      idempotencyKey: `first-publication:${contentTypeId}:${itemKey}:${relation}`,
      recipients,
      subject: { id: itemKey, type: contentTypeId },
      type: entry.type.id,
    }));
};

/** Followers read per page, so a busy root never loads its whole audience. */
export const CONTENT_FOLLOWER_PAGE_SIZE = 1000;

/**
 * One page of a first publication's root followers: members whose follow is
 * active now and started before the publication, after `cursor` by user id.
 * The page's event and the next page's intent commit together; the event
 * (stored even when nobody on the page is left) is the page's progress, so a
 * retried page finds it and stores no second continuation.
 */
const processFollowerPage = async (
  c: Context<EnvVitNode>,
  intent: Extract<
    ContentNotificationIntent,
    { trigger: "firstPublicationFollowers" }
  >,
): Promise<ContentNotificationOutcome> => {
  const registered = contentNotificationRegistryOf(c)?.get(intent.ruleId);
  const rule = registered?.rule;
  if (
    rule?.kind === "containerPublication" &&
    registered?.config.content.id === intent.contentTypeId
  ) {
    return await processContainerFollowerPage(c, intent, rule);
  }
  const rootDefinition = registered?.config.root ?? null;
  if (
    !registered ||
    rule?.kind !== "threadReply" ||
    !rule.rootFollowers ||
    !rootDefinition ||
    registered.config.content.id !== intent.contentTypeId
  ) {
    return { reason: "no_rules", status: "skipped" };
  }
  const entry = findContentModel(
    c.get("core").contentModels,
    intent.contentTypeId,
  );
  if (!entry) return { reason: "unregistered", status: "skipped" };
  const definition = contentDefinitionOf(entry.model);
  if (!definition.thread.enabled)
    return { reason: "no_rules", status: "skipped" };

  const content = await readContentNotificationRow(
    c,
    intent.contentTypeId,
    intent.itemId,
  );
  if (!content) return { reason: "gone", status: "skipped" };
  if (!isContentBaseRowPublic(content)) {
    return { reason: "not_public", status: "skipped" };
  }
  const rootKey = keyOf(content[definition.thread.rootField]);
  const parentKey = keyOf(content[definition.thread.parentField]);
  const [root, parent] = await Promise.all([
    rootKey ? readContentNotificationRow(c, rootDefinition.id, rootKey) : null,
    parentKey ? readContentNotificationRow(c, definition.id, parentKey) : null,
  ]);
  if (!root || !isContentBaseRowPublic(root)) {
    return { reason: "not_public", status: "skipped" };
  }

  const since = new Date(intent.publishedAt);
  const followers = await c
    .get("db")
    .select({ userId: core_content_follows.userId })
    .from(core_content_follows)
    .where(
      and(
        eq(core_content_follows.contentTypeId, rootDefinition.id),
        eq(core_content_follows.itemId, String(root.id)),
        isNull(core_content_follows.unfollowedAt),
        lte(core_content_follows.followedAt, since),
        gt(core_content_follows.userId, intent.cursor),
      ),
    )
    .orderBy(asc(core_content_follows.userId))
    .limit(CONTENT_FOLLOWER_PAGE_SIZE);
  const nextCursor =
    followers.length === CONTENT_FOLLOWER_PAGE_SIZE
      ? (followers.at(-1)?.userId ?? null)
      : null;

  const { author, exclude } = threadRecipients(rule, {
    actorId: intent.actorId,
    content,
    parent,
    root,
  });
  const recipients = recipientsFrom(
    followers.map(row => row.userId),
    exclude,
  );
  const itemKey = intent.itemId;
  const data: ContentThreadNotificationData = {
    ...threadData(rule, {
      content,
      contentTypeId: intent.contentTypeId,
      followSince: intent.publishedAt,
      parent,
      root,
      rootDefinition,
    }),
    relation: "followed",
  };

  return await publishFollowerPage(c, {
    actorId: author,
    data,
    entry,
    idempotencyKey: `first-publication:${intent.contentTypeId}:${itemKey}:followed:${intent.cursor}`,
    intent,
    nextCursor,
    recipients,
    type: rule.type.id,
  });
};

type FollowerPageIntent = Extract<
  ContentNotificationIntent,
  { trigger: "firstPublicationFollowers" }
>;

/**
 * Publishes one follower page and stores the next page's intent with it. The
 * page's event (stored even when nobody on the page is left) is its progress:
 * a retried page finds it and stores no second continuation.
 */
const publishFollowerPage = async (
  c: Context<EnvVitNode>,
  {
    actorId,
    data,
    entry,
    idempotencyKey,
    intent,
    nextCursor,
    recipients,
    type,
  }: {
    actorId: null | number;
    data: unknown;
    entry: NonNullable<ReturnType<typeof findContentModel>>;
    idempotencyKey: string;
    intent: FollowerPageIntent;
    nextCursor: null | number;
    recipients: number[];
    type: string;
  },
): Promise<ContentNotificationOutcome> => {
  const model = entry.model;
  const definition = contentDefinitionOf(model);
  const columns = model.columns as Record<string, PgColumn>;
  const table: PgTable = model.table;
  const id = contentIdFromKey(definition.idStrategy, intent.itemId);

  const published = await c.get("db").transaction(async tx => {
    // Holds off a delete until the event exists, so its cleanup sees it.
    const [locked] = await tx
      .select({ id: columns.id })
      .from(table)
      .where(eq(columns.id, id))
      .limit(1)
      .for("share");
    if (!locked) return null;

    const result = await c.get("notifications").publish({
      actorId,
      allowSelf: false,
      data,
      idempotencyKey,
      recipients,
      subject: { id: intent.itemId, type: intent.contentTypeId },
      tx,
      type,
    });
    if (!result.duplicate && nextCursor !== null) {
      await dispatchContentNotificationIntent(c, tx, {
        ...intent,
        cursor: nextCursor,
      });
    }

    return result;
  });

  c.get("notifications").flushAfterResponse();

  return published
    ? { published: published.duplicate ? 0 : 1, status: "processed" }
    : { reason: "gone", status: "skipped" };
};

type ContainerPublicationRule = Extract<
  RegisteredContentNotificationRule["rule"],
  { kind: "containerPublication" }
>;

/**
 * One page of the followers of the container a record was first published
 * in: members whose follow of that container is active now and started
 * before the publication, after `cursor` by user id. The record's author and
 * whoever published it hear nothing.
 */
const processContainerFollowerPage = async (
  c: Context<EnvVitNode>,
  intent: FollowerPageIntent,
  rule: ContainerPublicationRule,
): Promise<ContentNotificationOutcome> => {
  const entry = findContentModel(
    c.get("core").contentModels,
    intent.contentTypeId,
  );
  if (!entry) return { reason: "unregistered", status: "skipped" };
  const definition = contentDefinitionOf(entry.model);

  const content = await readContentNotificationRow(
    c,
    intent.contentTypeId,
    intent.itemId,
  );
  if (!content) return { reason: "gone", status: "skipped" };
  if (!isContentBaseRowPublic(content)) {
    return { reason: "not_public", status: "skipped" };
  }
  const containerKey = keyOf(content[rule.containerField]);
  if (!containerKey) return { published: 0, status: "processed" };

  const since = new Date(intent.publishedAt);
  const [followers, [container]] = await Promise.all([
    c
      .get("db")
      .select({ userId: core_content_follows.userId })
      .from(core_content_follows)
      .where(
        and(
          eq(core_content_follows.contentTypeId, rule.containerDefinitionId),
          eq(core_content_follows.itemId, containerKey),
          isNull(core_content_follows.unfollowedAt),
          lte(core_content_follows.followedAt, since),
          gt(core_content_follows.userId, intent.cursor),
        ),
      )
      .orderBy(asc(core_content_follows.userId))
      .limit(CONTENT_FOLLOWER_PAGE_SIZE),
    c
      .get("db")
      .select({ name: core_content_containers.name })
      .from(core_content_containers)
      .where(eq(core_content_containers.id, Number(containerKey)))
      .limit(1),
  ]);
  const nextCursor =
    followers.length === CONTENT_FOLLOWER_PAGE_SIZE
      ? (followers.at(-1)?.userId ?? null)
      : null;

  const author = userIdOf(content[rule.authorField]);
  const data: ContentContainerPublicationNotificationData = {
    container: contentNotificationText(container?.name),
    containerId: containerKey,
    contentId: intent.itemId,
    contentTypeId: intent.contentTypeId,
    followSince: intent.publishedAt,
    rootId: null,
    target: rule.target({ content }),
    title: contentNotificationText(
      rule.title ? rule.title({ content }) : titleFieldOf(definition, content),
    ),
  };

  return await publishFollowerPage(c, {
    actorId: author,
    data,
    entry,
    idempotencyKey: `first-publication:${intent.contentTypeId}:${intent.itemId}:container-followed:${intent.cursor}`,
    intent,
    nextCursor,
    recipients: recipientsFrom(
      followers.map(row => row.userId),
      [author, intent.actorId],
    ),
    type: rule.type.id,
  });
};

const loadDecision = async (
  c: Context<EnvVitNode>,
  intent: Extract<ContentNotificationIntent, { trigger: "moderationDecision" }>,
): Promise<ContentModerationDecision | null> => {
  const [submission] = await c
    .get("db")
    .select()
    .from(core_content_submissions)
    .where(eq(core_content_submissions.id, intent.submissionId))
    .limit(1);
  if (
    !submission ||
    submission.status !== intent.decision ||
    submission.contentTypeId !== intent.contentTypeId ||
    submission.itemId !== intent.itemId
  ) {
    return null;
  }

  return {
    authorId: submission.authorId,
    kind: submission.kind,
    reason: submission.status === "rejected" ? submission.reason : null,
    reviewerId: submission.reviewerId,
    status: intent.decision,
    submissionId: submission.id,
  };
};

const cleanUp = async (
  c: Context<EnvVitNode>,
  intent: Extract<ContentNotificationIntent, { trigger: "deleted" }>,
): Promise<ContentNotificationOutcome> => {
  const registry = contentNotificationRegistryOf(c);
  const entries = registry?.list ?? [];
  const asContent = entries
    .filter(entry => entry.config.content.id === intent.contentTypeId)
    .map(entry => entry.rule.type.id);
  const asRoot = entries
    .filter(entry => entry.config.root?.id === intent.contentTypeId)
    .map(entry => entry.rule.type.id);

  const ids = new Set<number>();
  const db = c.get("db");
  if (asContent.length > 0) {
    const rows = await db
      .select({ id: core_notification_events.id })
      .from(core_notification_events)
      .where(
        and(
          inArray(core_notification_events.type, asContent),
          eq(core_notification_events.subjectType, intent.contentTypeId),
          eq(core_notification_events.subjectId, intent.itemId),
        ),
      );
    for (const row of rows) ids.add(row.id);
  }
  if (asRoot.length > 0) {
    // Replies to a deleted root go with it - by a cascade that runs no
    // service code, so they are found through the root they point at.
    const rows = await db
      .select({ id: core_notification_events.id })
      .from(core_notification_events)
      .where(
        and(
          inArray(core_notification_events.type, asRoot),
          sql`${core_notification_events.data}->>'rootId' = ${intent.itemId}`,
        ),
      );
    for (const row of rows) ids.add(row.id);
  }

  const result = await detachNotificationEvents(c, [...ids]);

  return { ...result, status: "cleaned" };
};

/** Removes the moderators' "waiting for approval" items of a submission that stopped waiting. */
const cleanUpResolved = async (
  c: Context<EnvVitNode>,
  intent: Extract<ContentNotificationIntent, { trigger: "approvalResolved" }>,
): Promise<ContentNotificationOutcome> => {
  const registry = contentNotificationRegistryOf(c);
  const entries = intent.ruleIds.flatMap(id => {
    const entry = registry?.get(id);

    return entry ? [entry] : [];
  });
  if (entries.length === 0)
    return { removed: 0, status: "cleaned", updated: 0 };

  const idempotencyKey = contentApprovalPendingKey({
    contentTypeId: intent.contentTypeId,
    id: intent.submissionId,
  });
  const rows = await c
    .get("db")
    .select({ id: core_notification_events.id })
    .from(core_notification_events)
    .where(
      or(
        ...entries.map(entry =>
          and(
            eq(core_notification_events.pluginId, entry.pluginId),
            eq(core_notification_events.type, entry.rule.type.id),
            eq(core_notification_events.idempotencyKey, idempotencyKey),
          ),
        ),
      ),
    );
  const result = await detachNotificationEvents(
    c,
    rows.map(row => row.id),
  );

  return { ...result, status: "cleaned" };
};

/**
 * Tells the moderators who may decide a pending submission that it waits for
 * them. Recipients are resolved now, not when it was opened: whoever lost
 * `can_approve` since then, or never covered the record's container, hears
 * nothing.
 */
const processApprovalSubmitted = async (
  c: Context<EnvVitNode>,
  {
    definition,
    intent,
    rules,
  }: {
    definition: AnyContentTypeDefinition;
    intent: Extract<
      ContentNotificationIntent,
      { trigger: "approvalSubmitted" }
    >;
    rules: RegisteredContentNotificationRule[];
  },
): Promise<ContentNotificationOutcome> => {
  const scope = await loadContentSubmissionReviewScope(
    c,
    intent.submissionId,
    intent,
  );
  if (!scope) return { reason: "stale_submission", status: "skipped" };

  const reviewers = await findContentSubmissionReviewers(c, scope);
  if (reviewers.truncated) {
    await warn(
      c,
      `More than ${CONTENT_SUBMISSION_REVIEWER_LIMIT} users may hold can_approve for "${intent.contentTypeId}"; submission ${intent.submissionId} only considered the first ${CONTENT_SUBMISSION_REVIEWER_LIMIT}.`,
    );
  }
  const authorId = scope.submission.authorId;
  const recipients = recipientsFrom(reviewers.userIds, [authorId]);
  if (recipients.length === 0) return { published: 0, status: "processed" };

  const [container] = scope.current
    ? await c
        .get("db")
        .select({ name: core_content_containers.name })
        .from(core_content_containers)
        .where(eq(core_content_containers.id, scope.current.container.id))
        .limit(1)
    : [];
  const rootDefinition =
    rules.find(entry => entry.config.root)?.config.root ?? null;
  const data: ContentApprovalPendingNotificationData = {
    container: contentNotificationText(container?.name),
    contentId: intent.itemId,
    contentTypeId: intent.contentTypeId,
    kind: scope.submission.kind,
    rootId:
      definition.thread.enabled && rootDefinition
        ? keyOf(scope.row[definition.thread.rootField])
        : null,
    submissionId: intent.submissionId,
  };
  const idempotencyKey = contentApprovalPendingKey(scope.submission);
  const types = rules.flatMap(({ rule }) =>
    rule.kind === "approvalPending" ? [rule.type.id] : [],
  );

  const published = await c.get("db").transaction(async tx => {
    // Holds off a decision, a newer proposal or a delete until the events
    // exist, so the cleanup they store finds them. Only this row: locking the
    // record too would take the two locks in the opposite order to a write.
    const [locked] = await tx
      .select({ status: core_content_submissions.status })
      .from(core_content_submissions)
      .where(eq(core_content_submissions.id, intent.submissionId))
      .limit(1)
      .for("share");
    if (locked?.status !== "pending") return 0;

    for (const type of types) {
      await c.get("notifications").publish({
        // The submitter, never a recipient - the queue names them anyway.
        actorId: authorId,
        allowSelf: false,
        data,
        idempotencyKey,
        recipients,
        subject: { id: intent.itemId, type: intent.contentTypeId },
        tx,
        type,
      });
    }

    return types.length;
  });

  c.get("notifications").flushAfterResponse();

  return published === 0
    ? { reason: "stale_submission", status: "skipped" }
    : { published, status: "processed" };
};

/**
 * Processes one stored intent: reloads the records, checks they are still
 * eligible, resolves recipients and publishes through the core notification
 * system. Safe to run more than once - every publication carries a key
 * derived from the operation, so a retry finds the event it already stored.
 */
export const processContentNotificationIntent = async (
  c: Context<EnvVitNode>,
  payload: unknown,
): Promise<ContentNotificationOutcome> => {
  const parsed = contentNotificationIntentSchema.safeParse(payload);
  if (!parsed.success) {
    await warn(c, `Dropped an unreadable intent: ${parsed.error.message}`);

    return { reason: "invalid", status: "skipped" };
  }
  const intent = parsed.data;
  if (intent.trigger === "deleted") return await cleanUp(c, intent);
  if (intent.trigger === "approvalResolved") {
    return await cleanUpResolved(c, intent);
  }
  if (intent.trigger === "firstPublicationFollowers") {
    return await processFollowerPage(c, intent);
  }

  const registry = contentNotificationRegistryOf(c);
  const rules = intent.ruleIds.flatMap(id => {
    const entry = registry?.get(id);

    return entry &&
      entry.config.content.id === intent.contentTypeId &&
      entry.rule.on === intent.trigger
      ? [entry]
      : [];
  });
  if (rules.length < intent.ruleIds.length) {
    const missing = intent.ruleIds.filter(
      id => !rules.some(entry => entry.rule.type.id === id),
    );
    await warn(
      c,
      `Rules ${missing.join(", ")} of "${intent.contentTypeId}" are no longer registered; ${intent.trigger} of ${intent.itemId} skips them.`,
    );
  }
  if (rules.length === 0) return { reason: "no_rules", status: "skipped" };

  const entry = findContentModel(
    c.get("core").contentModels,
    intent.contentTypeId,
  );
  if (!entry) {
    await warn(c, `"${intent.contentTypeId}" is no longer registered.`);

    return { reason: "unregistered", status: "skipped" };
  }
  const definition = contentDefinitionOf(entry.model);
  if (intent.trigger === "approvalSubmitted") {
    return await processApprovalSubmitted(c, { definition, intent, rules });
  }

  const content = await readContentNotificationRow(
    c,
    intent.contentTypeId,
    intent.itemId,
  );
  if (!content) return { reason: "gone", status: "skipped" };
  // Checked again here, not trusted from the operation: a record hidden or
  // unpublished since then is not announced.
  if (
    intent.trigger === "firstPublication" &&
    !isContentBaseRowPublic(content)
  ) {
    return { reason: "not_public", status: "skipped" };
  }

  const decision =
    intent.trigger === "moderationDecision"
      ? await loadDecision(c, intent)
      : null;
  if (intent.trigger === "moderationDecision" && !decision) {
    return { reason: "stale_decision", status: "skipped" };
  }

  const rootDefinition =
    rules.find(entry => entry.config.root)?.config.root ?? null;
  const rootKey =
    definition.thread.enabled && rootDefinition
      ? keyOf(content[definition.thread.rootField])
      : null;
  const parentKey = definition.thread.enabled
    ? keyOf(content[definition.thread.parentField])
    : null;
  const [root, parent] = await Promise.all([
    rootKey && rootDefinition
      ? readContentNotificationRow(c, rootDefinition.id, rootKey)
      : null,
    parentKey ? readContentNotificationRow(c, definition.id, parentKey) : null,
  ]);
  if (
    intent.trigger === "firstPublication" &&
    root &&
    !isContentBaseRowPublic(root)
  ) {
    return { reason: "not_public", status: "skipped" };
  }

  const itemKey = intent.itemId;
  const operationKey =
    intent.trigger === "moderationDecision"
      ? `decision:${intent.contentTypeId}:${intent.submissionId}`
      : `first-publication:${intent.contentTypeId}:${itemKey}`;
  const context: ContentNotificationRuntimeContext = {
    actorId: intent.actorId,
    c,
    content,
    contentTypeId: intent.contentTypeId,
    decision,
    parent,
    root,
    trigger: intent.trigger,
  };

  // Older intents carry no publication time; they reach direct recipients only.
  const firstPublishedAt =
    intent.trigger === "firstPublication" ? (intent.publishedAt ?? null) : null;
  // The first follower page of each rule that notifies root followers. Every
  // page stores the next, so the root's audience is walked in bounded steps.
  // Followers of the record's container are walked the same way.
  const followerRules = firstPublishedAt
    ? rules.flatMap(({ rule }) =>
        (rule.kind === "threadReply" && rule.rootFollowers && root) ||
        rule.kind === "containerPublication"
          ? [rule]
          : [],
      )
    : [];

  // Plugin callbacks run here, before the transaction: they may read, and a
  // slow one must not hold locks.
  const publications: Publication[] = [];
  for (const { rule } of rules) {
    if (rule.kind === "threadReply") {
      publications.push(
        ...threadPublications(rule, {
          actorId: intent.actorId,
          content,
          contentTypeId: intent.contentTypeId,
          followSince: firstPublishedAt,
          parent,
          root,
          rootDefinition,
        }),
      );
    } else if (rule.kind === "moderationDecision" && decision) {
      const recipients = recipientsFrom([decision.authorId], [intent.actorId]);
      if (recipients.length === 0) continue;
      publications.push({
        // Decisions stay anonymous: the item names no moderator.
        actorId: null,
        allowSelf: false,
        data: {
          contentId: itemKey,
          contentTypeId: intent.contentTypeId,
          decision: decision.status,
          kind: decision.kind,
          reason: decision.reason,
          rootId: root ? String(root.id) : null,
          submissionId: decision.submissionId,
          target: rule.target({ content, decision, root }),
          title: contentNotificationText(
            rule.title
              ? rule.title({ content, root })
              : titleFieldOf(rootDefinition, root) ||
                  titleFieldOf(definition, content),
          ),
        },
        idempotencyKey: operationKey,
        recipients,
        subject: { id: itemKey, type: intent.contentTypeId },
        type: rule.type.id,
      });
    } else if (rule.kind === "custom") {
      const candidates = await rule.recipients(context);
      const recipients = recipientsFrom(
        candidates,
        rule.allowSelf ? [] : [intent.actorId],
      );
      if (recipients.length === 0) continue;
      const subjectType = rule.type.subjectType;
      publications.push({
        actorId: intent.actorId,
        allowSelf: rule.allowSelf,
        data: rule.data(context),
        idempotencyKey: operationKey,
        recipients,
        ...(subjectType === undefined || subjectType === intent.contentTypeId
          ? { subject: { id: itemKey, type: intent.contentTypeId } }
          : {}),
        type: rule.type.id,
      });
    }
  }
  if (publications.length === 0 && followerRules.length === 0) {
    return { published: 0, status: "processed" };
  }

  const model = entry.model;
  const columns = model.columns as Record<string, PgColumn>;
  const table: PgTable = model.table;
  const id = contentIdFromKey(definition.idStrategy, itemKey);

  const published = await c.get("db").transaction(async tx => {
    // Holds off a delete until the events exist, so its cleanup sees them.
    const [locked] = await tx
      .select({ id: columns.id })
      .from(table)
      .where(eq(columns.id, id))
      .limit(1)
      .for("share");
    if (!locked) return 0;

    // One transaction for every recipient group: all of the operation's
    // events commit together, or none do and the retry starts clean.
    for (const publication of publications) {
      await c.get("notifications").publish({ ...publication, tx });
    }
    if (firstPublishedAt) {
      for (const rule of followerRules) {
        await dispatchContentNotificationIntent(c, tx, {
          actorId: intent.actorId,
          contentTypeId: intent.contentTypeId,
          cursor: 0,
          itemId: itemKey,
          publishedAt: firstPublishedAt,
          ruleId: rule.type.id,
          trigger: "firstPublicationFollowers",
          v: 1,
        });
      }
    }

    return publications.length + followerRules.length;
  });

  c.get("notifications").flushAfterResponse();

  return published === 0
    ? { reason: "gone", status: "skipped" }
    : { published, status: "processed" };
};
