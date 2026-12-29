import type { Context } from "hono";

import type { ContentId } from "../../ids";
import type { AnyContentModel } from "../model";
import type { ContentSearchOperation } from "../search-sync";

import { requireContentId } from "../../ids";
import { reportContentEventFailures } from "../effects-log";
import { emitContentEvent } from "../emit";
import { resetContentLiveRecord } from "../live/hooks";
import { contentDefinitionOf } from "../model";
import { dispatchContentRevalidation } from "../revalidate-bridge";
import {
  contentSearchAdvancedValues,
  syncContentLocalizedSearch,
  syncContentSearch,
} from "../search-sync";

/** The committed transition {@link contentTrashEffects} follows up. */
export type ContentTrashTransition =
  | {
      action: "trashed";
      actorUserId: null | number;
      expiresAt: Date;
      operationId: string;
      row: Record<string, unknown>;
      trashedAt: Date;
      /** Whether the record was on the public site just before. */
      wasPublic: boolean;
    }
  | {
      action: "untrashed";
      actorUserId: null | number;
      /** Whether the record is back on the public site. */
      isPublic: boolean;
      operationId: string;
      row: Record<string, unknown>;
    };

/**
 * The follow-up to a committed trash or restore, run after the transaction:
 * the `trashed` / `untrashed` event (which expires the cached pages, lists,
 * sitemaps and public reads of the type and its dependents), the search
 * documents of every language, a revalidation request to the configured
 * front-end origins and, on trash, the live editing room - open editors are
 * told the record is gone and its unsaved live draft is discarded. Never a
 * `deleted` event: nothing permanent happened. Failures are logged, never
 * thrown - the write has committed. Server-only.
 */
export const contentTrashEffects = async (
  c: Context,
  { model, pluginId }: { model: AnyContentModel; pluginId: string },
  transition: ContentTrashTransition,
): Promise<void> => {
  const definition = contentDefinitionOf(model);
  const id: ContentId = requireContentId(
    definition.idStrategy,
    transition.row.id,
    definition.id,
  );
  const wasPublic =
    transition.action === "trashed" ? transition.wasPublic : false;
  const isPublic =
    transition.action === "untrashed" ? transition.isPublic : false;

  const event = await emitContentEvent(
    c,
    definition,
    transition.action,
    transition.action === "trashed"
      ? {
          actorUserId: transition.actorUserId,
          contentId: id,
          expiresAt: transition.expiresAt,
          operationId: transition.operationId,
          trashedAt: transition.trashedAt,
        }
      : {
          actorUserId: transition.actorUserId,
          contentId: id,
          operationId: transition.operationId,
        },
    { pluginId, publicState: { isPublic, wasPublic }, row: transition.row },
  );
  await reportContentEventFailures(c, {
    action: transition.action,
    contentTypeId: definition.id,
    event,
    itemId: id,
  });

  const operation: ContentSearchOperation =
    transition.action === "trashed" ? "trash" : "untrash";
  try {
    if (definition.search.enabled) {
      const advanced = await contentSearchAdvancedValues(c, model, id);
      await (definition.localization.enabled
        ? syncContentLocalizedSearch(c, model, {
            advanced,
            changed: true,
            operation,
            pluginId,
            row: transition.row,
          })
        : syncContentSearch(c, definition, {
            advanced,
            changed: true,
            operation,
            pluginId,
            row: transition.row,
          }));
    }
  } catch (error) {
    await c
      .get("log")
      ?.error(
        `[content-trash] ${definition.id} ${String(id)}: search documents were not updated (${error instanceof Error ? error.message : String(error)}). The search access job corrects them.`,
      );
  }

  const slug = definition.publicApi.enabled
    ? transition.row[definition.publicApi.slugField]
    : undefined;
  await dispatchContentRevalidation(c, {
    contentTypeId: definition.id,
    ...(definition.delivery.enabled
      ? {
          delivery: {
            sitemap: {
              contentChanged: wasPublic || isPublic,
              indexChanged: wasPublic !== isPublic,
            },
          },
        }
      : {}),
    id,
    isPublic,
    mode: "immediate",
    slugs: typeof slug === "string" && slug !== "" ? [slug] : [],
    wasPublic,
  });

  if (transition.action === "trashed") {
    await resetContentLiveRecord(
      c,
      { contentTypeId: definition.id, itemId: id },
      "deleted",
    );
  }
};
