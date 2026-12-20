import type { Context } from "hono";

import { core_content_containers as containers } from "@vitnode/api/database/content-containers";
import { createRequestMemo } from "@vitnode/api/lib/request-scope";
import { eq } from "drizzle-orm";

import {
  type ForumPollSettings,
  forumPollSettingsOf,
} from "@/polls/forum-settings";

const settingsMemo = createRequestMemo<ForumPollSettings>();

/** A forum's poll settings, read once per request and forum. Server-only. */
export const loadForumPollSettings = async (
  c: Context,
  forumId: number,
): Promise<ForumPollSettings> =>
  await settingsMemo.get(c, String(forumId), async () => {
    const [row] = await c
      .get("db")
      .select({ metadata: containers.metadata })
      .from(containers)
      .where(eq(containers.id, forumId))
      .limit(1);

    return forumPollSettingsOf(row?.metadata);
  });
