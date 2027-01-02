import {
  CONTENT_SYSTEM_ACTOR,
  setContentAccessRules,
} from "@vitnode/api/content/server";
import { core_content_follows } from "@vitnode/api/database/content-follows";
import { core_roles } from "@vitnode/api/database/roles";
import { core_users_secondary_roles } from "@vitnode/api/database/users";
import {
  type ImportedContentFollow,
  insertImportedContentFollow,
  insertImportedContentFollows,
} from "@vitnode/api/models/follow/import-follow";
import { expect, it } from "vitest";

import { forumContainers } from "@/content/forums";
import { createForumSite, FORUM, REPLIED, USER } from "@/tests/forum-site";

const READER = 9;
const inherit = "inherit" as const;
const everything = {
  comment: inherit,
  create: inherit,
  downloadAttachments: inherit,
  read: inherit,
  view: inherit,
};

// Following a private topic would show its title and tell of its replies.
it.each(["view", "read"] as const)(
  "nobody is made to follow what the forum's %s rule keeps from them",
  async action => {
    const site = createForumSite();
    const { id: topicId } = await site.importTopic();
    await site.inTransaction(async (c, tx) => {
      await tx.insert(core_roles).values({ id: READER });
      await tx
        .insert(core_users_secondary_roles)
        .values({ roleId: READER, userId: USER.VOTER });
      const { status } = await setContentAccessRules(
        c,
        tx,
        { family: forumContainers.id, scopeId: FORUM.HELP },
        { ...everything, [action]: { mode: "roles", roleIds: [READER] } },
        { actor: CONTENT_SYSTEM_ACTOR, expected: everything },
      );
      expect(status).toBe("applied");
    });

    await site.inTransaction(async (c, tx) => {
      const follow = (
        contentTypeId: string,
        itemId: number,
        userId: number,
      ): ImportedContentFollow => ({
        anonymous: false,
        contentTypeId,
        delivery: { email: "none", inApp: true },
        followedAt: REPLIED,
        itemId,
        mapping: "new",
        userId,
      });

      for (const [contentTypeId, itemId] of [
        ["forum.topic", topicId],
        [forumContainers.id, FORUM.HELP],
      ] as const) {
        const allowed = follow(contentTypeId, itemId, USER.VOTER);
        const denied = follow(contentTypeId, itemId, USER.STARTER);
        await expect(
          insertImportedContentFollows(c, tx, [allowed, denied]),
        ).rejects.toMatchObject({ code: "target_unreadable" });
        await expect(
          insertImportedContentFollow(c, tx, denied),
        ).rejects.toMatchObject({ code: "target_unreadable" });
        await expect(
          insertImportedContentFollow(c, tx, allowed),
        ).resolves.toMatchObject({ status: "imported" });
      }
    });
    expect(site.rows(core_content_follows).map(({ userId }) => userId)).toEqual(
      [USER.VOTER, USER.VOTER],
    );
  },
);
