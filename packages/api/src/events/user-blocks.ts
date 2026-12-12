import { z } from "zod";

import { USER_BLOCK_LEVELS } from "@/lib/user-blocks/const";
import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";

const pluginId = manifest.id;

const userBlockPayload = z.object({
  blockedUserId: z.number().int(),
  level: z.enum(USER_BLOCK_LEVELS),
  userId: z.number().int(),
});

/**
 * A member ignored or blocked another, or changed the level. Personal
 * relationship data: the blocked member is never told, so don't forward it
 * anywhere they could see.
 */
export const userBlockedEvent = defineEvent({
  pluginId,
  name: "user.blocked",
  payload: userBlockPayload,
});

/** A member stopped ignoring or blocking another; `level` is the one removed. */
export const userUnblockedEvent = defineEvent({
  pluginId,
  name: "user.unblocked",
  payload: userBlockPayload,
});

/** Every `user.blocked`/`user.unblocked` event core defines. */
export const userBlockEventDefinitions = [userBlockedEvent, userUnblockedEvent];
