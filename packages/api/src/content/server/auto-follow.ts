import type { Context } from "hono";

import type { FollowDelivery } from "../../lib/notifications/follow";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";

import { notificationsFollowSavedEvent } from "../../events/notifications";
import { getFollowPreferences } from "../../models/notifications/follow-preferences";
import { contentIdKey } from "../ids";
import { autoFollowContent, followsAnonymouslyByDefault } from "./follows";
import { contentThreadTarget, resolveContentThreadRoot } from "./thread-access";

/** A follow a member's reply started, for the event emitted after the commit. */
export interface ContentAutoFollow {
  contentTypeId: string;
  delivery: FollowDelivery;
  itemId: string;
  userId: number;
}

/**
 * Follows the thread root a member just replied in, when their account turned
 * auto-follow on, the root's type has `follow` and they may read the root.
 * Call it from an accepted member write - a published reply or a create
 * waiting for approval - inside its transaction, so a rollback leaves no
 * follow behind. A member who already decided about the root keeps that
 * decision. Server-only.
 */
export const autoFollowContentThreadRoot = async (
  c: Context,
  tx: ContentDatabase,
  {
    definition,
    row,
    userId,
  }: {
    definition: AnyContentTypeDefinition;
    row: Record<string, unknown>;
    userId: number;
  },
): Promise<ContentAutoFollow | null> => {
  const target = contentThreadTarget(definition);
  if (!target?.follow.enabled) return null;

  const preferences = await getFollowPreferences(tx, userId);
  if (!preferences.autoFollowOnReply) return null;

  // The root the validated thread relation names, read as this member reads it.
  const readable = await resolveContentThreadRoot(
    c,
    definition,
    row[definition.thread.rootField],
  );
  if (!readable) return null;

  const key = {
    contentTypeId: target.id,
    itemId: readable.rootId,
    userId,
  };
  const anonymous = await followsAnonymouslyByDefault(c, userId);
  const followed = await autoFollowContent(tx, key, {
    anonymous,
    delivery: preferences.defaultDelivery,
  });
  if (!followed) return null;

  return {
    contentTypeId: target.id,
    delivery: preferences.defaultDelivery,
    itemId: contentIdKey(readable.rootId),
    userId,
  };
};

/** Announces a follow {@link autoFollowContentThreadRoot} started, once its write committed. */
export const emitContentAutoFollow = async (
  c: Context,
  follow: ContentAutoFollow | null,
): Promise<void> => {
  if (!follow) return;
  await c
    .get("events")
    .emit(notificationsFollowSavedEvent, { ...follow, auto: true });
};
