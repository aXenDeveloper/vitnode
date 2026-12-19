import type { ApiPluginContract } from "@vitnode/api/lib/plugin";

import { buildApiPlugin } from "@vitnode/api/lib/plugin";

import { buildContentPublicModule } from "@/api/builders";
import {
  forumTopicPinnedEvent,
  forumTopicUnpinnedEvent,
} from "@/api/event-definitions";
import {
  commentNotifications,
  topicNotifications,
} from "@/api/lib/notifications";
import { adminModule } from "@/api/modules/admin/admin.module";
import { forumModule } from "@/api/modules/forum/forum.module";
import { forumContainers } from "@/content/forums";
import { commentContent } from "@/database/comments";
import { topicContent } from "@/database/topics";
import { forumHomePage } from "@/editable-pages/forum-home";
import { forumNewTopicPage } from "@/editable-pages/forum-new-topic";
import { forumPage } from "@/editable-pages/forum-page";
import { forumTopicPage } from "@/editable-pages/forum-topic";
import messages from "@/locales/api";
import { manifest } from "@/manifest.gen";
import { staffPermissions } from "@/staff-permissions";

export const forumApiPlugin = () =>
  buildApiPlugin({
    manifest,
    // Moderators can pin a notice to a forum (and, optionally, everything
    // below it); grants live in the `forum_forums` moderator module.
    announcements: { containers: [forumContainers] },
    contentNotifications: [commentNotifications, topicNotifications],
    editablePages: [
      forumHomePage,
      forumPage,
      forumTopicPage,
      forumNewTopicPage,
    ],
    eventDefinitions: [forumTopicPinnedEvent, forumTopicUnpinnedEvent],
    messages,
    modules: [
      adminModule,
      forumModule,
      buildContentPublicModule({
        containers: [forumContainers],
        contentTypes: [topicContent, commentContent],
      }),
    ],
    permissionStaff: staffPermissions,
  });

export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof forumApiPlugin>
>;
