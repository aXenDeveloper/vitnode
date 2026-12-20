import { z } from "zod";

import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";

const pluginId = manifest.id;

const fieldPayload = z.object({
  fieldId: z.number().int(),
  key: z.string(),
});

/** An administrator added a custom profile field. */
export const profileFieldCreatedEvent = defineEvent({
  pluginId,
  name: "profile_field.created",
  payload: fieldPayload.extend({ type: z.string() }),
});

/**
 * A field's category, labels, audience, eligibility or options changed. `widened` is
 * `true` when its audience became wider; existing answers stay at their old
 * audience until each member confirms.
 */
export const profileFieldUpdatedEvent = defineEvent({
  pluginId,
  name: "profile_field.updated",
  payload: fieldPayload.extend({ widened: z.boolean() }),
});

/** The fields were put in a new order. */
export const profileFieldReorderedEvent = defineEvent({
  pluginId,
  name: "profile_field.reordered",
  payload: z.object({ fieldIds: z.array(z.number().int()) }),
});

/** A field was archived: hidden everywhere, its answers kept. */
export const profileFieldArchivedEvent = defineEvent({
  pluginId,
  name: "profile_field.archived",
  payload: fieldPayload,
});

/** An archived field was restored as disabled. */
export const profileFieldRestoredEvent = defineEvent({
  pluginId,
  name: "profile_field.restored",
  payload: fieldPayload,
});

/** A field and every answer to it were permanently deleted. */
export const profileFieldDeletedEvent = defineEvent({
  pluginId,
  name: "profile_field.deleted",
  payload: fieldPayload.extend({ answers: z.number().int() }),
});

/**
 * A member's custom profile answers changed, by the member or by staff. Lists
 * which fields changed, never their values.
 */
export const userProfileFieldsUpdatedEvent = defineEvent({
  pluginId,
  name: "user.profile_fields.updated",
  payload: z.object({
    fieldIds: z.array(z.number().int()),
    source: z.enum(["member", "staff"]),
    userId: z.number().int(),
  }),
});

/** An admin adds an empty profile field category. */
export const profileFieldCategoryCreatedEvent = defineEvent({
  pluginId,
  name: "profile_field_category.created",
  payload: z.object({ categoryId: z.number().int() }),
});

/** An admin renames or translates a category. */
export const profileFieldCategoryUpdatedEvent = defineEvent({
  pluginId,
  name: "profile_field_category.updated",
  payload: z.object({ categoryId: z.number().int() }),
});

/** An admin reorders the categories. */
export const profileFieldCategoryReorderedEvent = defineEvent({
  pluginId,
  name: "profile_field_category.reordered",
  payload: z.object({ categoryIds: z.array(z.number().int()) }),
});

/** An admin deletes an empty category. */
export const profileFieldCategoryDeletedEvent = defineEvent({
  pluginId,
  name: "profile_field_category.deleted",
  payload: z.object({ categoryId: z.number().int() }),
});

export const profileFieldEventDefinitions = [
  profileFieldCategoryCreatedEvent,
  profileFieldCategoryUpdatedEvent,
  profileFieldCategoryReorderedEvent,
  profileFieldCategoryDeletedEvent,

  profileFieldArchivedEvent,
  profileFieldCreatedEvent,
  profileFieldDeletedEvent,
  profileFieldReorderedEvent,
  profileFieldRestoredEvent,
  profileFieldUpdatedEvent,
  userProfileFieldsUpdatedEvent,
];
