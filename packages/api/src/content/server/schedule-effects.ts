import type { Context } from "hono";

import { z } from "zod";

import type { ContentLocaleInvalidation } from "../cache";
import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentEditorialOutcome } from "./editorial-service";
import type { AnyContentModel } from "./model";

import {
  contentLocaleInvalidations,
  diffContentPublicLocaleStates,
} from "../cache";
import { CONTENT_ID_KEY_LENGTH, CONTENT_SCHEDULE_ACTIONS } from "../const";
import { parseContentId } from "../ids";
import { contentEditorialEffects } from "./editorial-effects";
import { contentDefinitionOf, findContentModel } from "./model";
import { contentPublicLocaleStates } from "./public-locales";
import { dispatchContentRevalidation } from "./revalidate-bridge";
import { recordContentScheduleEffectsError } from "./schedules-model";
import { isContentRowPublic } from "./search-document";

const scheduledLocales = async (
  c: Context,
  model: AnyContentModel,
  payload: ContentScheduleEffectsPayload,
  itemId: ContentId,
  row: Record<string, unknown>,
): Promise<ContentLocaleInvalidation[]> => {
  const [after, before] = await Promise.all([
    contentPublicLocaleStates(c, model, itemId, { row }),
    contentPublicLocaleStates(c, model, itemId, {
      row: {
        ...row,
        // `publishedAt` only has to be a past instant for the predicate; the real
        // one is on the row when it was public, and irrelevant when it was not.
        publishedAt: payload.wasPublic
          ? (row.publishedAt ?? new Date(0))
          : null,
        status: payload.wasPublic ? "published" : "draft",
      },
    }),
  ]);

  return contentLocaleInvalidations({
    changed: "shared",
    defaultLocale: model.definition.localization.defaultLocale,
    fallback: model.definition.localization.fallback,
    states: diffContentPublicLocaleStates(before, after),
  });
};

export const contentScheduleEffectsPayloadSchema = z.object({
  changedFields: z.array(z.string()),
  contentTypeId: z.string().min(1),
  itemId: z.union([
    z.number().int().positive(),
    z.string().min(1).max(CONTENT_ID_KEY_LENGTH),
  ]),
  operation: z.enum(CONTENT_SCHEDULE_ACTIONS),
  pluginId: z.string().min(1),
  previousSlug: z.string().nullable(),
  /** `null` only if the transition somehow wrote no revision. */
  revisionId: z.number().int().positive().nullable(),
  /** The row as the transition returned it, JSON-flattened. */
  row: z.record(z.string(), z.json()),
  scheduleId: z.number().int().positive(),
  scheduledBy: z.number().int().nullable(),
  version: z.number().int().positive(),
  wasPublic: z.boolean(),
});

export type ContentScheduleEffectsPayload = z.infer<
  typeof contentScheduleEffectsPayloadSchema
>;

const reviveDates = (
  definition: AnyContentTypeDefinition,
  row: Record<string, unknown>,
): Record<string, unknown> => {
  const dateColumns = [
    "createdAt",
    "updatedAt",
    ...(definition.publication.enabled ? ["publishedAt"] : []),
    ...(definition.visibility.enabled ? ["hiddenAt"] : []),
    ...Object.entries(definition.fields)
      .filter(([, field]) => field.kind === "dateTime")
      .map(([name]) => name),
  ];

  const revived = { ...row };
  for (const name of dateColumns) {
    const value = revived[name];
    if (typeof value !== "string") continue;

    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) revived[name] = parsed;
  }

  return revived;
};

const rowVersion = (row: Record<string, unknown>): number =>
  typeof row.version === "number" ? row.version : 1;

export interface ContentScheduleEffectsOutcome {
  /** Why this run failed, when it did. Also written to the schedule row. */
  error?: string;
  status: "delivered" | "superseded" | "unregistered";
}

export const runContentScheduleEffects = async (
  c: Context,
  payload: ContentScheduleEffectsPayload,
): Promise<ContentScheduleEffectsOutcome> => {
  const entry = findContentModel(
    c.get("core").contentModels,
    payload.contentTypeId,
  );

  // The plugin went away since the publish: there is no definition left to
  // announce with, and throwing would only retry until the queue gives up.
  if (!entry) {
    await recordContentScheduleEffectsError(
      c.get("db"),
      payload.scheduleId,
      `Content type "${payload.contentTypeId}" is no longer registered, so its scheduled ${payload.operation} was never announced.`,
    );

    return { status: "unregistered" };
  }

  const definition = contentDefinitionOf(entry.model);
  const row = reviveDates(definition, payload.row);

  const itemId = parseContentId(definition.idStrategy, payload.itemId);
  if (itemId === null) {
    await recordContentScheduleEffectsError(
      c.get("db"),
      payload.scheduleId,
      `Scheduled ${payload.operation} names ${JSON.stringify(payload.itemId)}, which is not a ${definition.idStrategy} identifier of "${payload.contentTypeId}".`,
    );

    return { status: "unregistered" };
  }

  const isPublic = isContentRowPublic(row);

  const live = await entry.model.service(c).findRowById(itemId);
  if (
    !live ||
    rowVersion(live) !== payload.version ||
    isContentRowPublic(live) !== isPublic
  ) {
    await recordContentScheduleEffectsError(
      c.get("db"),
      payload.scheduleId,
      null,
    );

    return { status: "superseded" };
  }

  const outcome: ContentEditorialOutcome<AnyContentTypeDefinition> = {
    changed: true,
    changedFields: payload.changedFields,
    operation: payload.operation,
    previousSlug: payload.previousSlug,
    publicState: { isPublic, wasPublic: payload.wasPublic },
    restoredFromRevisionId: null,
    revisionId: payload.revisionId,
    row: row as never,
    version: payload.version,
  };

  // The interactive routes' helper, so listeners cannot tell the two apart.
  const { event, search, searchByLocale } = await contentEditorialEffects(
    c,
    definition,
    outcome,
    {
      // Enumerates a localized record into one document per translation.
      model: entry.model,
      // The content type's owner, frozen into the payload by the executor:
      // `c.get("plugin")` says `@vitnode/core` in the queue handler.
      pluginId: payload.pluginId,
      scheduledBy: payload.scheduledBy,
      scheduleId: payload.scheduleId,
    },
  );

  const currentSlug = definition.publicApi.enabled
    ? row[definition.publicApi.slugField]
    : undefined;

  const revalidation = await dispatchContentRevalidation(c, {
    contentTypeId: definition.id,
    ...(definition.delivery.enabled
      ? {
          delivery: {
            sitemap: {
              contentChanged: payload.wasPublic || isPublic,
              indexChanged: payload.wasPublic !== isPublic,
            },
          },
        }
      : {}),
    id: itemId,
    isPublic,
    // The record's publication state gates every language, so every locale that
    // had a page, or has one now, is expired. Absent when not localized.
    ...(definition.localization.enabled && definition.publicApi.enabled
      ? {
          locales: await scheduledLocales(c, entry.model, payload, itemId, row),
        }
      : {}),
    mode: "immediate",
    // Both: a transition that moved the URL expires the old one too.
    slugs: [
      ...new Set(
        [payload.previousSlug, currentSlug].filter(
          (slug): slug is string => typeof slug === "string" && slug !== "",
        ),
      ),
    ],
    wasPublic: payload.wasPublic,
  });

  const failures: string[] = [];

  // `EventsModel.emit` never throws, so this is the only place a dead listener
  // or a broker outage is visible, and the only way it is retried.
  if (event && event.failures.length > 0) {
    failures.push(
      `event: ${event.failures
        .map(
          failure =>
            `${failure.pluginId}:${failure.module}:${failure.listener} (${failure.error})`,
        )
        .join(", ")}`,
    );
  }

  if (search?.error) failures.push(`search: ${search.error.message}`);

  // One failed language fails the run: it would be missing from search until
  // the next rebuild.
  for (const outcome of searchByLocale ?? []) {
    if (outcome.error) {
      failures.push(`search (${outcome.documentId}): ${outcome.error.message}`);
    }
  }

  // Every configured origin has to accept it: one app accepting an unpublish
  // while another does not leaves the withdrawn page cached and readable.
  // `attempted: 0` is no failure: no tag to expire, or no origin configured.
  if (
    revalidation.attempted > 0 &&
    revalidation.delivered < revalidation.attempted
  ) {
    failures.push(
      `cache: ${revalidation.delivered}/${revalidation.attempted} web origins accepted the invalidation`,
    );
  }

  const error = failures.length > 0 ? failures.join("; ") : null;
  await recordContentScheduleEffectsError(
    c.get("db"),
    payload.scheduleId,
    error,
  );

  if (error) {
    // Thrown so the queue's own backoff retries *this* - never the publish.
    throw new Error(
      `Scheduled ${payload.operation} of ${payload.contentTypeId}#${payload.itemId} committed, but its effects did not (${error}).`,
    );
  }

  return { status: "delivered" };
};
