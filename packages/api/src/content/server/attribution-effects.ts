import type { Context } from "hono";

import type { EventEmitResult } from "../../models/events";
import type { ContentAttributionTarget } from "./provenance";

import { parseContentId } from "../ids";
import { emitContentEvent } from "./emit";
import { contentDefinitionOf, findContentModel } from "./model";
import { contentPublicStateOf } from "./page-cache";
import { dispatchContentRevalidation } from "./revalidate-bridge";
import { visibilityChange } from "./visibility";
import { contentVisibilityRevalidation } from "./visibility-effects";

/** What {@link contentHistoricalAttributionEffects} did. */
export interface ContentAttributionEffectsResult {
  /**
   * The `attribution_changed` event, or `null` when the record no longer
   * exists. A cache that could not be expired is in `failures`, with the module
   * `page-cache` or `content-public-cache`: a page may then show the old name
   * until its entry runs out, so call the function again.
   */
  event: EventEmitResult | null;
  /** How many `content.revalidateOrigins` were told, and how many accepted. */
  revalidation: { attempted: number; delivered: number };
}

const NOTHING: ContentAttributionEffectsResult = {
  event: null,
  revalidation: { attempted: 0, delivered: 0 },
};

/**
 * The follow-up to `setContentHistoricalAttribution()`. Call it after the
 * transaction committed, when the result was `applied` and the record was
 * already public - not for records the same import just created.
 *
 * Emits `content.{id}.attribution_changed`, which names the record and the
 * field but never the old or the new name. On a public record it also drops
 * every cached public read and page that may hold the old attribution, without
 * serving it once more, tells `content.revalidateOrigins`, and lets open
 * threads read the record again. It sends no notification, writes no revision
 * and leaves the search index alone, which holds no attribution. Server-only.
 *
 * @example
 * ```ts
 * const result = await c.get("db").transaction(async tx =>
 *   setContentHistoricalAttribution(c, tx, target, { type: "anonymous" }),
 * );
 * if (result.status === "applied") {
 *   const { event } = await contentHistoricalAttributionEffects(c, target);
 *   if (event?.failures.length) retryLater(target);
 * }
 * ```
 */
export const contentHistoricalAttributionEffects = async (
  c: Context,
  { contentTypeId, field, itemId }: ContentAttributionTarget,
): Promise<ContentAttributionEffectsResult> => {
  const registered = findContentModel(
    c.get("core")?.contentModels ?? [],
    contentTypeId,
  );
  if (!registered) return NOTHING;
  const { model, pluginId } = registered;
  const definition = contentDefinitionOf(model);
  const id = parseContentId(definition.idStrategy, itemId);
  if (id === null) return NOTHING;

  const row = (await model.service(c).findById(id)) as null | Record<
    string,
    unknown
  >;
  // A record deleted since took its pages with it.
  if (!row) return NOTHING;

  const event = await emitContentEvent(
    c,
    definition,
    "attribution_changed",
    { contentId: id, field },
    {
      pluginId,
      publicState: contentPublicStateOf(definition, row, row),
      row,
    },
  );
  if (!definition.publicApi.enabled) return { ...NOTHING, event };

  return {
    event,
    revalidation: await dispatchContentRevalidation(
      c,
      await contentVisibilityRevalidation(c, model, {
        row,
        visibility: visibilityChange({
          actorUserId: null,
          after: row,
          before: row,
        }),
      }),
    ),
  };
};
