import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { eq } from "drizzle-orm";

import type { EnvVitNode } from "../../../middlewares/global.middleware";
import type { ContentNotificationIntent } from "../../../modules/content/tasks/content-notifications.task";
import type { AnyContentTypeDefinition } from "../../types";

import { contentIdFromKey } from "../../ids";
import { contentDefinitionOf, type findContentModel } from "../model";
import { contentNotificationText } from "./define";
import { dispatchContentNotificationIntent } from "./intents";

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

/** Followers read per page, so a busy root never loads its whole audience. */
export const CONTENT_FOLLOWER_PAGE_SIZE = 1000;

/** One page of a first publication's followers, as the queue stores it. */
export type FollowerPageIntent = Extract<
  ContentNotificationIntent,
  { trigger: "firstPublicationFollowers" }
>;

/** A positive integer user id, or `null`. */
export const userIdOf = (value: unknown): null | number =>
  typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : null;

/** A row's `admin.titleField`, cut to what a notification stores. */
export const titleFieldOf = (
  definition: AnyContentTypeDefinition | null,
  row: null | Row,
): string =>
  definition?.admin.titleField && row
    ? contentNotificationText(row[definition.admin.titleField])
    : "";

/** Valid user ids from `ids`, once each, without `exclude`. */
export const recipientsFrom = (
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

/**
 * Publishes one follower page and stores the next page's intent with it. The
 * page's event (stored even when nobody on the page is left) is its progress:
 * a retried page finds it and stores no second continuation.
 */
export const publishFollowerPage = async (
  c: Context<EnvVitNode>,
  {
    actorId,
    data,
    entry,
    idempotencyKey,
    intent,
    next,
    recipients,
    type,
  }: {
    actorId: null | number;
    data: unknown;
    entry: NonNullable<ReturnType<typeof findContentModel>>;
    idempotencyKey: string;
    intent: FollowerPageIntent;
    /** The next page's intent, or `null` on the last page. */
    next: FollowerPageIntent | null;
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
    if (!result.duplicate && next) {
      await dispatchContentNotificationIntent(c, tx, next);
    }

    return result;
  });

  c.get("notifications").flushAfterResponse();

  return published
    ? { published: published.duplicate ? 0 : 1, status: "processed" }
    : { reason: "gone", status: "skipped" };
};
