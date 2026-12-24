import type { Context } from "hono";

import type { EventEmitResult } from "../../models/events";
import type { ContentDeliveryInvalidation } from "../cache";
import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDeliveryOutcome } from "./delivery-writes";

import { reportContentEventFailures } from "./effects-log";
import { emitContentEvent } from "./emit";

/** The delivery events {@link contentDeliveryEffects} emitted. */
export interface ContentDeliveryEffectsResult {
  events: EventEmitResult[];
}

/**
 * Emits `delivery_slug_changed` when a write moved a record's canonical URL,
 * and `delivery_redirect_created` when it also left a redirect from the old
 * path. Emits nothing when the slug did not change or the engine could not
 * build a canonical path. Listener failures are logged, not thrown.
 * Called by the editorial and translation effects for types with `delivery`.
 */
export const contentDeliveryEffects = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  delivery: ContentDeliveryOutcome | undefined,
  { pluginId }: { pluginId: string },
): Promise<ContentDeliveryEffectsResult> => {
  const events: EventEmitResult[] = [];

  // `contentChanged` is "public before or after", so its absence proves a draft's
  // slug moved - no cached page ever showed it.
  const publicState =
    delivery?.sitemap.contentChanged === false
      ? { isPublic: false, wasPublic: false }
      : undefined;

  const announce = async (
    action: "delivery_redirect_created" | "delivery_slug_changed",
    payload: Record<string, unknown>,
    { itemId, locale }: { itemId: ContentId; locale: null | string },
  ): Promise<void> => {
    const event = await emitContentEvent(
      c,
      definition,
      action,
      payload as never,
      { pluginId, publicState },
    );

    events.push(event);
    await reportContentEventFailures(c, {
      action,
      contentTypeId: definition.id,
      event,
      itemId,
      // Only for a localized URL: which language nobody heard about matters.
      ...(locale === null ? {} : { locale }),
    });
  };

  // No buildable canonical path, no delivery fact to announce: a slug written
  // straight into the database, or a localized content type with a shared slug,
  // which has several URLs.
  if (
    delivery === undefined ||
    !delivery.slugChanged ||
    delivery.canonicalPath === null
  ) {
    return { events };
  }

  await announce(
    "delivery_slug_changed",
    {
      canonicalPath: delivery.canonicalPath,
      contentId: delivery.itemId,
      locale: delivery.locale,
      previousPath: delivery.previousPath,
      previousSlug: delivery.previousSlug,
      slug: delivery.slug,
    },
    { itemId: delivery.itemId, locale: delivery.locale },
  );

  if (
    delivery.redirectCreated &&
    delivery.previousPath !== null &&
    delivery.previousSlug !== null
  ) {
    await announce(
      "delivery_redirect_created",
      {
        canonicalPath: delivery.canonicalPath,
        contentId: delivery.itemId,
        locale: delivery.locale,
        previousPath: delivery.previousPath,
        previousSlug: delivery.previousSlug,
      },
      { itemId: delivery.itemId, locale: delivery.locale },
    );
  }

  return { events };
};

/**
 * The delivery part of a revalidation request: always present for a type with
 * `delivery` (a shared SEO field can change every locale's `<head>`), with the
 * sitemap flags from the write's outcome. `undefined` without `delivery`.
 */
export const contentDeliveryInvalidation = (
  definition: AnyContentTypeDefinition,
  delivery: ContentDeliveryOutcome | undefined,
): ContentDeliveryInvalidation | undefined => {
  if (!definition.delivery.enabled) return undefined;

  // A mutation that reported no delivery outcome touched no slug-bearing path,
  // but a shared SEO field may still have moved what every locale's `<head>`
  // renders. Only the sitemap is conditional.
  return {
    sitemap: delivery?.sitemap ?? {
      contentChanged: false,
      indexChanged: false,
    },
  };
};
