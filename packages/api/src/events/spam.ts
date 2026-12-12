import { z } from "zod";

import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";

const pluginId = manifest.id;

/**
 * A public write matched a word filter or a new-member link rule. `action`
 * is what happened to it: `replace` (saved with the words masked),
 * `moderate` (saved into the approval queue) or `reject` (not saved).
 */
export const filterMatchedEvent = defineEvent({
  pluginId,
  name: "moderation.filter.matched",
  payload: z.object({
    action: z.enum(["replace", "moderate", "reject"]),
    /** The content type, or `profile` for a name or profile text. */
    contentTypeId: z.string(),
    /** Word filters that matched; empty for a link rule alone. */
    filterIds: z.array(z.number().int()),
    newMemberLink: z.boolean(),
    userId: z.number().int().nullable(),
  }),
});

/** The spam service called a sign-up, a post or profile text spam. */
export const spamDetectedEvent = defineEvent({
  pluginId,
  name: "moderation.spam.detected",
  payload: z.object({
    kind: z.enum(["content", "profile", "sign_up"]),
    service: z.string(),
    /** `null` for a sign-up: the account does not exist yet. */
    userId: z.number().int().nullable(),
    verdict: z.literal("spam"),
  }),
});

/** A moderator marked a member as a spammer: suspended, content queued for hiding. */
export const spammerMarkedEvent = defineEvent({
  pluginId,
  name: "moderation.spammer.marked",
  payload: z.object({
    hiddenCount: z.number().int(),
    markedById: z.number().int(),
    sanctionId: z.number().int(),
    userId: z.number().int(),
  }),
});

export const wordFilterCreatedEvent = defineEvent({
  pluginId,
  name: "moderation.word_filter.created",
  payload: z.object({ filterId: z.number().int() }),
});

export const wordFilterUpdatedEvent = defineEvent({
  pluginId,
  name: "moderation.word_filter.updated",
  payload: z.object({ filterId: z.number().int() }),
});

export const wordFilterDeletedEvent = defineEvent({
  pluginId,
  name: "moderation.word_filter.deleted",
  payload: z.object({ filterId: z.number().int() }),
});

export const spamSettingsUpdatedEvent = defineEvent({
  pluginId,
  name: "moderation.spam_settings.updated",
  payload: z.object({ updatedById: z.number().int() }),
});

/** Every word filter and anti-spam event core defines. */
export const spamEventDefinitions = [
  filterMatchedEvent,
  spamDetectedEvent,
  spammerMarkedEvent,
  wordFilterCreatedEvent,
  wordFilterUpdatedEvent,
  wordFilterDeletedEvent,
  spamSettingsUpdatedEvent,
];
