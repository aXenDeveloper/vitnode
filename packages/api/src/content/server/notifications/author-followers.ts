import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, asc, eq, gt, inArray, isNull, ne, or } from "drizzle-orm";

import type { EnvVitNode } from "../../../middlewares/global.middleware";
import type { AnyContentModel } from "../model";
import type {
  ContentAuthorPublicationNotificationData,
  ResolvedContentNotificationRule,
} from "./define";
import type {
  ContentNotificationOutcome,
  FollowerPageIntent,
} from "./follower-page";

import { core_content_follows } from "../../../database/content-follows";
import { core_user_follows } from "../../../database/user-follows";
import { followDelivers } from "../../../models/notifications/follow";
import { contentDefinitionOf, findContentModel } from "../model";
import { isContentBaseRowPublic } from "../visibility";
import { readContentNotificationRow } from "./access";
import { contentNotificationText } from "./define";
import {
  CONTENT_FOLLOWER_PAGE_SIZE,
  publishFollowerPage,
  recipientsFrom,
  titleFieldOf,
  userIdOf,
} from "./follower-page";
import { contentNotificationRegistryOf } from "./intents";

type Row = Record<string, unknown>;

type AuthorPublicationRule = Extract<
  ResolvedContentNotificationRule,
  { kind: "authorPublication" }
>;

/**
 * The record's authors in their stored order: the to-one field's value, or
 * the to-many field's junction rows by position.
 */
const readAuthors = async (
  c: Context<EnvVitNode>,
  model: AnyContentModel,
  rule: AuthorPublicationRule,
  content: Row,
): Promise<number[]> => {
  if (!rule.authorsMultiple) {
    const author = userIdOf(content[rule.authorField]);

    return author === null ? [] : [author];
  }

  const junction = model.advancedTables.junctions[rule.authorField] as
    | PgTable
    | undefined;
  if (!junction) return [];
  const columns = junction as unknown as Record<string, PgColumn>;
  const rows = await c
    .get("db")
    .select({ userId: columns.relatedItemId })
    .from(junction)
    .where(eq(columns.itemId, content.id))
    .orderBy(asc(columns.position));

  return recipientsFrom(
    rows.map(row => row.userId as number),
    [],
  );
};

/**
 * Of `userIds`, who hears about the record through a follow of its
 * container: the content type has a `containerPublication` rule and their
 * follow of the container is active, delivers what was published then and
 * notifies in the app or by email.
 */
const containerNotified = async (
  c: Context<EnvVitNode>,
  {
    content,
    contentTypeId,
    since,
    userIds,
  }: { content: Row; contentTypeId: string; since: Date; userIds: number[] },
): Promise<number[]> => {
  if (userIds.length === 0) return [];
  const container = (
    contentNotificationRegistryOf(c)?.rulesFor(
      contentTypeId,
      "firstPublication",
    ) ?? []
  ).find(entry => entry.rule.kind === "containerPublication")?.rule;
  if (container?.kind !== "containerPublication") return [];
  const value = content[container.containerField];
  if (typeof value !== "number" && typeof value !== "string") return [];

  const rows = await c
    .get("db")
    .select({ userId: core_content_follows.userId })
    .from(core_content_follows)
    .where(
      and(
        eq(core_content_follows.contentTypeId, container.containerDefinitionId),
        eq(core_content_follows.itemId, String(value)),
        inArray(core_content_follows.userId, userIds),
        isNull(core_content_follows.unfollowedAt),
        followDelivers(core_content_follows, since),
        or(
          eq(core_content_follows.inApp, true),
          ne(core_content_follows.email, "none"),
        ),
      ),
    );

  return rows.map(row => row.userId);
};

/** Of `userIds`, who follows one of `authorIds` since before the publication. */
const followersOf = async (
  c: Context<EnvVitNode>,
  {
    authorIds,
    since,
    userIds,
  }: { authorIds: number[]; since: Date; userIds: number[] },
): Promise<number[]> => {
  if (authorIds.length === 0 || userIds.length === 0) return [];
  const rows = await c
    .get("db")
    .selectDistinct({ userId: core_user_follows.followerId })
    .from(core_user_follows)
    .where(
      and(
        inArray(core_user_follows.followerId, userIds),
        inArray(core_user_follows.followingId, authorIds),
        isNull(core_user_follows.unfollowedAt),
        followDelivers(core_user_follows, since),
      ),
    );

  return rows.map(row => row.userId);
};

/**
 * One page of the followers of one of a record's authors (`authorIndex`, in
 * stored order): members whose follow is active now and started before the
 * publication, after `cursor` by user id. A follower of an earlier author
 * already heard, and one notified through the container hears that way; the
 * authors and whoever published the record hear nothing. When an author's
 * followers run out, the next page walks the next author's.
 */
export const processAuthorFollowerPage = async (
  c: Context<EnvVitNode>,
  intent: FollowerPageIntent,
  rule: AuthorPublicationRule,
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

  const authors = await readAuthors(c, entry.model, rule, content);
  const index = intent.authorIndex ?? 0;
  const authorId = authors.at(index);
  if (authorId === undefined) return { published: 0, status: "processed" };

  const since = new Date(intent.publishedAt);
  const followers = await c
    .get("db")
    .select({ userId: core_user_follows.followerId })
    .from(core_user_follows)
    .where(
      and(
        eq(core_user_follows.followingId, authorId),
        isNull(core_user_follows.unfollowedAt),
        followDelivers(core_user_follows, since),
        gt(core_user_follows.followerId, intent.cursor),
      ),
    )
    .orderBy(asc(core_user_follows.followerId))
    .limit(CONTENT_FOLLOWER_PAGE_SIZE);
  const nextCursor =
    followers.length === CONTENT_FOLLOWER_PAGE_SIZE
      ? (followers.at(-1)?.userId ?? null)
      : null;
  const candidates = followers.map(row => row.userId);

  const [heardEarlier, viaContainer] = await Promise.all([
    followersOf(c, {
      authorIds: authors.slice(0, index),
      since,
      userIds: candidates,
    }),
    containerNotified(c, {
      content,
      contentTypeId: intent.contentTypeId,
      since,
      userIds: candidates,
    }),
  ]);

  const data: ContentAuthorPublicationNotificationData = {
    authorId,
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
    actorId: authorId,
    data,
    entry,
    idempotencyKey: `first-publication:${intent.contentTypeId}:${intent.itemId}:author-followed:${authorId}:${intent.cursor}`,
    intent,
    next:
      nextCursor !== null
        ? { ...intent, cursor: nextCursor }
        : index + 1 < authors.length
          ? { ...intent, authorIndex: index + 1, cursor: 0 }
          : null,
    recipients: recipientsFrom(candidates, [
      ...authors,
      intent.actorId,
      ...heardEarlier,
      ...viaContainer,
    ]),
    type: rule.type.id,
  });
};
