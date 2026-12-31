import type { Context } from "hono";

import type { AnyContentTypeDefinition } from "../types";
import type {
  ContentEditorialEffectsOptions,
  ContentEditorialEffectsResult,
} from "./editorial-effects";
import type { ContentEditorialOutcome } from "./editorial-service";
import type { AnyContentModel } from "./model";
import type { ContentRevalidationRequest } from "./revalidate-bridge";
import type { ContentVisibilityChange } from "./visibility";

import {
  contentLocaleInvalidations,
  diffContentPublicLocaleStates,
} from "../cache";
import { requireContentId } from "../ids";
import { contentEditorialEffects } from "./editorial-effects";
import { contentDefinitionOf } from "./model";
import { contentPublicLocaleStates } from "./public-locales";
import { dispatchContentRevalidation } from "./revalidate-bridge";

/** {@link contentEditorialEffects}'s result plus how many revalidation origins were tried and reached. */
export interface ContentVisibilityEffectsResult extends ContentEditorialEffectsResult {
  revalidation: { attempted: number; delivered: number };
}

const NOTHING: ContentVisibilityEffectsResult = {
  event: null,
  revalidation: { attempted: 0, delivered: 0 },
  search: null,
};

/**
 * The revalidation request a hide or unhide sends to `content.revalidateOrigins`:
 * the record, its slug, whether it was and is public, the locales whose
 * public state changed, and the sitemap flags for a type with `delivery`.
 * Always `mode: "immediate"`.
 */
export const contentVisibilityRevalidation = async (
  c: Context,
  model: AnyContentModel,
  {
    row,
    visibility,
  }: {
    row: Record<string, unknown>;
    visibility: ContentVisibilityChange;
  },
): Promise<ContentRevalidationRequest> => {
  const definition = contentDefinitionOf(model);
  const { isPublic, wasPublic } = visibility;
  const id = requireContentId(definition.idStrategy, row.id, definition.id);
  const slug = definition.publicApi.enabled
    ? row[definition.publicApi.slugField]
    : undefined;

  const locales =
    definition.localization.enabled && definition.publicApi.enabled
      ? contentLocaleInvalidations({
          changed: "shared",
          defaultLocale: definition.localization.defaultLocale,
          fallback: definition.localization.fallback,
          states: diffContentPublicLocaleStates(
            await contentPublicLocaleStates(c, model, id, {
              row: { ...row, ...visibility.before },
            }),
            await contentPublicLocaleStates(c, model, id, { row }),
          ),
        })
      : undefined;

  return {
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
    ...(locales === undefined ? {} : { locales }),
    mode: "immediate",
    slugs: typeof slug === "string" && slug !== "" ? [slug] : [],
    wasPublic,
  };
};

/**
 * The follow-up to a committed hide or unhide: {@link contentEditorialEffects},
 * then a revalidation request (`dispatchContentRevalidation`) to the
 * configured front-end origins. Does nothing when the outcome changed nothing
 * or carries no visibility change.
 */
export const contentVisibilityEffects = async (
  c: Context,
  model: AnyContentModel,
  outcome: ContentEditorialOutcome<AnyContentTypeDefinition>,
  { pluginId }: Pick<ContentEditorialEffectsOptions, "pluginId">,
): Promise<ContentVisibilityEffectsResult> => {
  if (!outcome.changed || !outcome.visibility) return NOTHING;

  const definition = contentDefinitionOf(model);
  const effects = await contentEditorialEffects(c, definition, outcome, {
    model,
    pluginId,
  });

  // Last: front ends refetch on this, after the API's own caches expired.
  // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
  const revalidation = await dispatchContentRevalidation(
    c,
    await contentVisibilityRevalidation(c, model, {
      row: outcome.row,
      visibility: outcome.visibility,
    }),
  );

  return { ...effects, revalidation };
};
