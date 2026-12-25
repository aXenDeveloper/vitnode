import type { ApiPluginContract } from "@vitnode/api/lib/plugin";

import { buildApiPlugin } from "@vitnode/api/lib/plugin";

import { forumAnalyticsSources } from "@/api/analytics/sources";
import { forumAuditActions } from "@/api/audit-actions";
import { buildContentPublicModule } from "@/api/builders";
import {
  forumPollEventDefinitions,
  forumTopicPinnedEvent,
  forumTopicSolutionClearedEvent,
  forumTopicSolutionSelectedEvent,
  forumTopicUnpinnedEvent,
} from "@/api/event-definitions";
import {
  commentNotifications,
  topicNotifications,
} from "@/api/lib/notifications";
import { forumSolutionNotification } from "@/api/lib/solution-notification";
import { adminModule } from "@/api/modules/admin/admin.module";
import { forumModule } from "@/api/modules/forum/forum.module";
import { forumPollAuditActions } from "@/api/polls/audit";
import { forumPollPersonalData } from "@/api/polls/personal-data";
import { forumContainers } from "@/content/forums";
import { commentContent } from "@/database/comments";
import { topicContent } from "@/database/topics";
import { forumHomePage } from "@/editable-pages/forum-home";
import { forumNewTopicPage } from "@/editable-pages/forum-new-topic";
import { forumPage } from "@/editable-pages/forum-page";
import { forumTopicPage } from "@/editable-pages/forum-topic";
import messages from "@/locales/api";
import { manifest } from "@/manifest.gen";
import { roleSettings } from "@/role-settings";
import { staffPermissions } from "@/staff-permissions";

export const forumApiPlugin = () =>
  buildApiPlugin({
    manifest,
    analytics: { sources: forumAnalyticsSources },
    auditActions: [...forumAuditActions, ...forumPollAuditActions],
    contentNotifications: [commentNotifications, topicNotifications],
    editablePages: [
      forumHomePage,
      forumPage,
      forumTopicPage,
      forumNewTopicPage,
    ],
    eventDefinitions: [
      forumTopicPinnedEvent,
      forumTopicUnpinnedEvent,
      forumTopicSolutionSelectedEvent,
      forumTopicSolutionClearedEvent,
      ...forumPollEventDefinitions,
    ],
    messages,
    notificationTypes: [forumSolutionNotification],
    modules: [
      adminModule,
      forumModule,
      buildContentPublicModule({
        containers: [forumContainers],
        contentTypes: [topicContent, commentContent],
      }),
    ],
    permissionStaff: staffPermissions,
    personalData: forumPollPersonalData,
    roleSettings,
  });

export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof forumApiPlugin>
>;
