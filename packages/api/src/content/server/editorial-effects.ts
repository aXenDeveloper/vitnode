import type { Context } from "hono";

import type { EventEmitResult } from "../../models/events";
import type { ContentEventAction } from "../events";
import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDeliveryEffectsResult } from "./delivery-effects";
import type { ContentEditorialOutcome } from "./editorial-service";
import type { AnyContentModel } from "./model";
import type { ContentSearchSyncOutcome } from "./search-sync";

import { requireContentId } from "../ids";
import { contentDeliveryEffects } from "./delivery-effects";
import { logContentFailure, reportContentEventFailures } from "./effects-log";
import { emitContentEvent } from "./emit";
import { contentPublicStateOf, invalidateContentPages } from "./page-cache";
import {
  contentSearchAdvancedValues,
  syncContentLocalizedSearch,
  syncContentSearch,
} from "./search-sync";

/** A `delete` has no event action of its own beyond the existing one. */
const EVENT_ACTION: Record<
  ContentEditorialOutcome<unknown>["operation"],
  ContentEventAction
> = {
  create: "created",
  delete: "deleted",
  hide: "hidden",
  publish: "published",
  restore: "restored",
  unhide: "unhidden",
  unpublish: "unpublished",
  update: "updated",
};

const payloadFor = (
  outcome: ContentEditorialOutcome<AnyContentTypeDefinition>,
  {
    scheduledBy,
    scheduleId,
  }: Pick<ContentEditorialEffectsOptions, "scheduledBy" | "scheduleId">,
): Record<string, unknown> => {
  const base = {
    contentId: outcome.row.id,
    revisionId: outcome.revisionId ?? undefined,
    // Both present only when a schedule caused this: who set it up, and which
    // booking it is - the idempotency key for a listener that must act once
    // across the effects task's retries. The envelope's actor says who acts
    // now.
    ...(scheduledBy === undefined ? {} : { scheduledBy }),
    ...(scheduleId === undefined ? {} : { scheduleId }),
    version: outcome.version,
  };

  switch (outcome.operation) {
    case "create":
      return outcome.duplicatedFromId === undefined
        ? base
        : { ...base, duplicatedFromId: outcome.duplicatedFromId };
    case "hide":
    case "unhide": {
      const row = outcome.row as { hiddenAt?: unknown; id?: unknown };
      const payload: Record<string, unknown> = {
        actorUserId: outcome.visibility?.actorUserId ?? null,
        contentId: row.id,
        ...(outcome.revisionId === null
          ? {}
          : { revisionId: outcome.revisionId, version: outcome.version }),
      };

      if (outcome.operation === "hide" && row.hiddenAt instanceof Date) {
        payload.hiddenAt = row.hiddenAt;
      }

      return payload;
    }
    case "publish": {
      const publishedAt = (outcome.row as { publishedAt?: unknown })
        .publishedAt;

      return publishedAt instanceof Date
        ? { ...base, publishedAt }
        : { ...base };
    }
    case "restore":
      return {
        ...base,
        changedFields: outcome.changedFields,
        restoredFromRevisionId: outcome.restoredFromRevisionId,
      };
    case "update":
      return { ...base, changedFields: outcome.changedFields };
    default:
      return base;
  }
};

/** Options for {@link contentEditorialEffects}. */
export interface ContentEditorialEffectsOptions {
  /**
   * The model, needed to re-index a localized type (every locale's document)
   * and to read the collection values a search document includes.
   */
  model?: AnyContentModel;
  /** The plugin that owns the content type, and therefore the event. */
  pluginId: string;

  /** The user who scheduled the change, for a write run by the scheduler. */
  scheduledBy?: null | number;

  /** The schedule that ran, for a write run by the scheduler. */
  scheduleId?: number;
}

/** What {@link contentEditorialEffects} did; `event` is `null` when the record didn't change. */
export interface ContentEditorialEffectsResult {
  /** The delivery events, for a content type with `delivery`. */
  delivery?: ContentDeliveryEffectsResult;

  event: EventEmitResult | null;
  /** The search sync outcome; `null` when nothing changed, or for a localized type with `search` (see `searchByLocale`). */
  search: ContentSearchSyncOutcome | null;
  /**
   * One outcome per language, for a localized content type. Empty for every
   * other one, whose single outcome is on `search`.
   */
  searchByLocale?: ContentSearchSyncOutcome[];
}

/**
 * The follow-up to a committed write made through the editorial service: the
 * content event (via `emitContentEvent`, which also expires the engine's
 * page-cache tags), a log entry for any listener that failed, the delivery
 * events for a slug change or redirect, and the search re-index. Server-only.
 *
 * The generated routes call it after every editorial write; a custom write
 * path through `model.editorialService` must call it too, since the service
 * itself emits nothing. Does nothing when `outcome.changed` is false, unless
 * languages of the record moved without it: those are re-indexed and their
 * cached pages expired. Listener failures are logged, never thrown - the write
 * has already committed.
 */
export const contentEditorialEffects = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  outcome: ContentEditorialOutcome<AnyContentTypeDefinition>,
  { model, pluginId, scheduledBy, scheduleId }: ContentEditorialEffectsOptions,
): Promise<ContentEditorialEffectsResult> => {
  const languagesMoved = (outcome.movedTranslations ?? 0) > 0;
  if (!outcome.changed && !languagesMoved) {
    return { event: null, search: null };
  }

  const action = EVENT_ACTION[outcome.operation];

  // The announcements and the index are independent, so they run side by side.
  // Among the announcements order is kept: the delivery events follow the
  // ordinary one.
  const announce = async (): Promise<{
    delivery: ContentDeliveryEffectsResult | undefined;
    event: EventEmitResult | null;
  }> => {
    // The record was in this state already, so there is no event to expire
    // the pages of the languages that just joined it.
    if (!outcome.changed) {
      await invalidateContentPages(
        c,
        definition,
        action,
        { contentId: outcome.row.id },
        contentPublicStateOf(definition, outcome.row, outcome.row),
      );

      return { delivery: undefined, event: null };
    }

    const event = await emitContentEvent(
      c,
      definition,
      action,
      payloadFor(outcome, { scheduledBy, scheduleId }) as never,
      // The plugin that owns the content type, not the module handling the
      // request, on interactive and scheduled paths alike.
      {
        pluginId,
        publicState: outcome.publicState,
        row: outcome.row,
      },
    );

    // Logged here for every caller: only the scheduled path records the failure
    // and retries, so a dead listener on a clicked publish would be invisible.
    // The write has committed, so the response stays a success.
    await reportContentEventFailures(c, {
      action,
      contentTypeId: definition.id,
      event,
      itemId: idOf(definition, outcome.row),
    });

    const delivery = definition.delivery.enabled
      ? await contentDeliveryEffects(c, definition, outcome.delivery, {
          pluginId,
        })
      : undefined;

    return { delivery, event };
  };

  // A localized record is indexed once per published translation, and a mutation
  // of the *record* moves every one of them: its publication state gates them
  // all, and a shared field is in all of them.
  if (definition.localization.enabled && definition.search.enabled) {
    const [{ delivery, event }, searchByLocale] = await settleAll(
      announce(),
      model
        ? (async () =>
            await syncContentLocalizedSearch(c, model, {
              // Each rewrite has to carry the shared collections too, or a
              // title edit would drop the FAQ out of every language.
              advanced: await contentSearchAdvancedValues(
                c,
                model,
                idOf(definition, outcome.row),
              ),
              // Languages that were still drafts can be published without the
              // base row moving, and those documents are the ones missing from
              // the index.
              changed: outcome.changed || languagesMoved,
              changedFields: outcome.changedFields,
              operation: outcome.operation,
              pluginId,
              row: outcome.row,
            }))()
        : warnMissingModel(c, definition),
    );

    return {
      ...(delivery === undefined ? {} : { delivery }),
      event,
      search: null,
      searchByLocale,
    };
  }

  const [{ delivery, event }, search] = await settleAll(
    announce(),
    (async () =>
      await syncContentSearch(c, definition, {
        // Read back only the collections the document is made of.
        advanced: model
          ? await contentSearchAdvancedValues(
              c,
              model,
              idOf(definition, outcome.row),
            )
          : undefined,
        changed: outcome.changed,
        changedFields: outcome.changedFields,
        operation: outcome.operation,
        pluginId,
        row: outcome.row,
      }))(),
  );

  return {
    ...(delivery === undefined ? {} : { delivery }),
    event,
    search,
  };
};

/**
 * `Promise.all` that lets every effect finish before reporting a failure, so a
 * search outage cannot leave the event half-announced in the background.
 */
const settleAll = async <A, B>(
  first: Promise<A>,
  second: Promise<B>,
): Promise<[A, B]> => {
  const [a, b] = await Promise.allSettled([first, second]);
  if (a.status === "rejected") throw a.reason;
  if (b.status === "rejected") throw b.reason;

  return [a.value, b.value];
};

const idOf = (definition: AnyContentTypeDefinition, row: object): ContentId =>
  requireContentId(
    definition.idStrategy,
    (row as { id?: unknown }).id,
    definition.id,
  );

const warnMissingModel = async (
  c: Context,
  definition: AnyContentTypeDefinition,
): Promise<ContentSearchSyncOutcome[]> => {
  await logContentFailure(
    c,
    `[content-search] ${definition.id} is localized and searchable, but contentEditorialEffects was called without \`model\`, so no document was written. Pass the content model.`,
  );

  return [];
};
