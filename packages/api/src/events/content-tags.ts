import { z } from "zod";

import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";

const pluginId = manifest.id;

const tag = {
  label: z.string(),
  slug: z.string(),
  tagId: z.number().int(),
};

/** A staff member added a tag to the vocabulary. */
export const contentTagCreatedEvent = defineEvent({
  pluginId,
  name: "content.tag.created",
  payload: z.object(tag),
});

/** A tag was renamed. `previousSlug` stays as an alias that still resolves. */
export const contentTagUpdatedEvent = defineEvent({
  pluginId,
  name: "content.tag.updated",
  payload: z.object({
    ...tag,
    previousLabel: z.string(),
    previousSlug: z.string(),
  }),
});

/** A tag was archived: it leaves the picker, record chips and suggestions. */
export const contentTagArchivedEvent = defineEvent({
  pluginId,
  name: "content.tag.archived",
  payload: z.object(tag),
});

/** An archived tag is active again, with the associations it had. */
export const contentTagRestoredEvent = defineEvent({
  pluginId,
  name: "content.tag.restored",
  payload: z.object(tag),
});

/**
 * A tag was merged into another. Emitted when the merge starts; its
 * associations move to the target in background batches.
 */
export const contentTagMergedEvent = defineEvent({
  pluginId,
  name: "content.tag.merged",
  payload: z.object({
    sourceId: z.number().int(),
    sourceSlug: z.string(),
    targetId: z.number().int(),
    targetSlug: z.string(),
  }),
});

/**
 * A member suggested a tag the vocabulary lacked. It waits for staff in
 * AdminCP; until then only the records that suggested it carry it, and
 * readers do not see it.
 */
export const contentTagSuggestedEvent = defineEvent({
  pluginId,
  name: "content.tag.suggested",
  payload: z.object({ ...tag, userId: z.number().int() }),
});

/** Staff approved a suggestion: the tag joins the vocabulary and shows on its records. */
export const contentTagApprovedEvent = defineEvent({
  pluginId,
  name: "content.tag.approved",
  payload: z.object({ ...tag, suggestedBy: z.number().int().nullable() }),
});

/** Staff rejected a suggestion: the tag and its associations are deleted. */
export const contentTagRejectedEvent = defineEvent({
  pluginId,
  name: "content.tag.rejected",
  payload: z.object({ ...tag, suggestedBy: z.number().int().nullable() }),
});

/**
 * Staff changed whether a tag is recommended or which roles may add it.
 * `roleIds` is `null` when everyone may.
 */
export const contentTagOptionsChangedEvent = defineEvent({
  pluginId,
  name: "content.tag.options_changed",
  payload: z.object({
    ...tag,
    recommended: z.boolean(),
    roleIds: z.array(z.number().int()).nullable(),
  }),
});

/** Every `content.tag.*` event core defines. */
export const contentTagEventDefinitions = [
  contentTagCreatedEvent,
  contentTagUpdatedEvent,
  contentTagArchivedEvent,
  contentTagRestoredEvent,
  contentTagMergedEvent,
  contentTagSuggestedEvent,
  contentTagApprovedEvent,
  contentTagRejectedEvent,
  contentTagOptionsChangedEvent,
];
