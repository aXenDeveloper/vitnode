import { z } from "zod";

import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";

const pluginId = manifest.id;

const contentBookmarkPayload = z.object({
  contentTypeId: z.string(),
  /** Canonical id key of the record. */
  itemId: z.string(),
  userId: z.number().int(),
});

/**
 * A member bookmarked a record for the first time; saving it again emits
 * nothing. Private: ids only, never a title or URL. Don't notify the author,
 * award reputation or show it in any public activity or live stream.
 */
export const contentBookmarkSavedEvent = defineEvent({
  pluginId,
  name: "content.bookmark.saved",
  payload: contentBookmarkPayload,
});

/** A member removed one of their bookmarks. Private, like `content.bookmark.saved`. */
export const contentBookmarkRemovedEvent = defineEvent({
  pluginId,
  name: "content.bookmark.removed",
  payload: contentBookmarkPayload,
});

/** Every `content.bookmark.*` event core defines. */
export const contentBookmarkEventDefinitions = [
  contentBookmarkSavedEvent,
  contentBookmarkRemovedEvent,
];
