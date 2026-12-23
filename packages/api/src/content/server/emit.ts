import type { Context } from "hono";

import { randomUUID } from "node:crypto";

import type { EventEmitResult } from "../../models/events";
import type {
  ContentAttributionChangedPayload,
  ContentClosedPayload,
  ContentCreatedPayload,
  ContentDeletedPayload,
  ContentDuplicableCreatedPayload,
  ContentDuplicatedPayload,
  ContentEventAction,
  ContentHiddenPayload,
  ContentMovedPayload,
  ContentPublishedPayload,
  ContentReopenedPayload,
  ContentTranslationCreatedPayload,
  ContentTranslationDeletedPayload,
  ContentTranslationPublishedPayload,
  ContentTranslationRestoredPayload,
  ContentTranslationUnpublishedPayload,
  ContentTranslationUpdatedPayload,
  ContentUnhiddenPayload,
  ContentUnpublishedPayload,
  ContentUpdatedPayload,
} from "../events";
import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentPublicState } from "./page-cache";

import { EventPayloadValidationError } from "../../lib/event-definition";
import { deleteReactions } from "../../lib/reactions/service";
import { followContentSubmissionContainer } from "../approvals/server/follow-container";
import { contentContainerFieldOf } from "../containers/association";
import { contentEventDefinitionOf } from "../event-definitions";
import { contentIdKey } from "../ids";
import { recordContentEventActivity } from "./activity";
import { queueContentAutoTranslations } from "./auto-translate-on-write";
import { queueContentMentions } from "./mentions";
import { invalidateContentPages } from "./page-cache";
import { publishContentRefresh } from "./refresh/publish";

type ContentPayload =
  | ContentAttributionChangedPayload<ContentId>
  | ContentClosedPayload<ContentId>
  | ContentCreatedPayload<ContentId>
  | ContentDeletedPayload<ContentId>
  | ContentDuplicableCreatedPayload<ContentId>
  | ContentDuplicatedPayload<ContentId>
  | ContentHiddenPayload<ContentId>
  | ContentMovedPayload<ContentId>
  | ContentPublishedPayload<ContentId>
  | ContentReopenedPayload<ContentId>
  | ContentTranslationCreatedPayload<ContentId>
  | ContentTranslationDeletedPayload<ContentId>
  | ContentTranslationPublishedPayload<ContentId>
  | ContentTranslationRestoredPayload<AnyContentTypeDefinition>
  | ContentTranslationUnpublishedPayload<ContentId>
  | ContentTranslationUpdatedPayload<AnyContentTypeDefinition>
  | ContentUnhiddenPayload<ContentId>
  | ContentUnpublishedPayload<ContentId>
  | ContentUpdatedPayload<AnyContentTypeDefinition>;

/**
 * Emits `content.{definition.id}.{action}` (its `contentEvent` definition) on
 * the request's event bus, with any `Date` in `payload` sent as an ISO string,
 * invalidates the cached pages and public reads that show the content type,
 * and only then sends the live refresh signals (`publishContentRefresh`) to
 * open AdminCP lists and threads - so a client that reacts reads the new
 * state. Call it after the write's transaction has committed, never inside
 * it: a rolled-back write must not be announced. The generated routes already
 * emit every built-in event; use this from custom write paths. A plain
 * `model.service(c)` or `model.editorialService(c)` write emits nothing on
 * its own. Server-only.
 *
 * @returns The event bus result, with a page-cache invalidation failure or a
 * payload the content type's event schema rejects (`module: "validation"`; no
 * listener ran) appended to `failures` rather than thrown - the write has
 * already committed.
 */
export const emitContentEvent = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  action: ContentEventAction,
  payload: ContentPayload,
  options?: {
    pluginId?: string;
    /**
     * Whether the record was public before and after the write. Pass it whenever
     * it is known: without it every write - a draft's autosave included - expires
     * the content type's cached lists.
     */
    publicState?: ContentPublicState;
    /**
     * The record after the write, or as it was just before a delete. Live
     * refresh routes a threaded record to its thread with it; a deleted one
     * cannot be read back, so pass it on every delete of a threaded type.
     */
    row?: null | Record<string, unknown>;
  },
): Promise<EventEmitResult> => {
  const wire = Object.fromEntries(
    Object.entries(payload).map(([key, value]) => [
      key,
      value instanceof Date ? value.toISOString() : value,
    ]),
  );
  // Every content write announces itself here once its transaction has
  // committed, so this is where cached pages learn the content moved. Neither
  // waits for the other: a listener does not read the page cache, and the cache
  // does not care who listened. A failure travels with the event's own, so the
  // scheduled path retries it.
  const event = contentEventDefinitionOf(definition, action);
  // Before the pages expire, so a thread re-rendered next shows the entry.
  await recordContentEventActivity(c, definition, action, wire);
  const announce = async (): Promise<EventEmitResult> => {
    try {
      return await c
        .get("events")
        .emit(event, wire, { pluginId: options?.pluginId });
    } catch (error) {
      if (!(error instanceof EventPayloadValidationError)) throw error;
      await c.get("log")?.error(error.message);

      return {
        delivered: 0,
        eventId: randomUUID(),
        failures: [
          {
            error: error.message,
            listener: event.name,
            module: "validation",
            pluginId: options?.pluginId ?? event.pluginId,
          },
        ],
        status: "delivered",
      };
    }
  };
  const [result, pageCacheFailure] = await Promise.all([
    announce(),
    invalidateContentPages(
      c,
      definition,
      action,
      payload,
      options?.publicState,
    ),
  ]);

  // A record that moved to another container takes its pending approvals - and
  // its replies' - to the new container's moderators.
  const moved = contentContainerFieldOf(definition)?.name;
  if (
    action === "updated" &&
    moved !== undefined &&
    "changedFields" in payload &&
    Array.isArray(payload.changedFields) &&
    (payload.changedFields as string[]).includes(moved)
  ) {
    await followContentSubmissionContainer(
      c,
      definition,
      payload.contentId,
    ).catch(async (error: unknown) => {
      await c
        .get("log")
        ?.error(
          `[content-approvals] ${definition.id}: pending submissions could not follow the record to its new container (${error instanceof Error ? error.message : String(error)}).`,
        );
    });
  }

  // A deleted record takes its reactions, and the reputation they gave, along.
  if (action === "deleted" && definition.reactions.enabled) {
    await deleteReactions(c, {
      ids: [contentIdKey(payload.contentId)],
      pluginId: options?.pluginId ?? event.pluginId,
      type: definition.id,
    }).catch(async (error: unknown) => {
      await c
        .get("log")
        ?.error(
          `[reactions] ${definition.id}: reactions of a deleted record were not removed (${error instanceof Error ? error.message : String(error)}). The daily cleanup will.`,
        );
    });
  }

  // Mentions follow the text: new ones notify, removed ones are retracted.
  await queueContentMentions(c, {
    action,
    contentId: payload.contentId,
    definition,
    payload,
    pluginId: options?.pluginId ?? event.pluginId,
  });

  queueContentAutoTranslations(c, {
    action,
    contentId: payload.contentId,
    definition,
    payload,
    publicState: options?.publicState,
  });

  // After the caches above, so whoever reads again on this signal misses them.
  await publishContentRefresh(c, {
    action,
    contentId: payload.contentId,
    definition,
    publicState: options?.publicState,
    row: options?.row,
  });

  return pageCacheFailure === null
    ? result
    : { ...result, failures: [...result.failures, pageCacheFailure] };
};
