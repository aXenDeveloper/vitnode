import type { ApiPluginContract } from "@vitnode/api/lib/plugin";

import { buildApiPlugin } from "@vitnode/api/lib/plugin";

import { forumAnalyticsReport } from "@/api/analytics/report";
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
import { forumStatsMaintenance } from "@/api/lib/events";
import {
  commentNotifications,
  topicNotifications,
} from "@/api/lib/notifications";
import { forumSolutionNotification } from "@/api/lib/solution-notification";
import { adminModule } from "@/api/modules/admin/admin.module";
import { forumModule } from "@/api/modules/forum/forum.module";
import { forumPollAuditActions } from "@/api/polls/audit";
import { forumPollMaintenance } from "@/api/polls/effects";
import { forumPollPersonalData } from "@/api/polls/personal-data";
import { forumContainers } from "@/content/forums";
import { topicRef } from "@/content/refs";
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

/** Options of {@link forumApiPlugin}. */
export interface ForumApiPluginOptions {
  /**
   * How many tags one topic may carry, a whole number from 1 to 20. Defaults to
   * `5`. The write routes, the topic forms and trusted server code follow it.
   *
   * After lowering it, a topic with more tags keeps them, whatever else is
   * edited. It takes a new tag only once it is within the limit.
   */
  topicTagsMax?: number;
}

/**
 * The forum's API half, registered in the app's `src/vitnode.api.config.ts`. Its
 * frontend half is `forumPlugin` from `@vitnode/forum/config`.
 *
 * @throws At startup when `topicTagsMax` isn't a whole number from 1 to 20.
 *
 * @example
 * ```ts
 * // src/vitnode.api.config.ts
 * import { forumApiPlugin } from "@vitnode/forum/config.api";
 * import { buildApiConfig } from "@vitnode/api/vitnode.config";
 *
 * export const vitNodeApiConfig = buildApiConfig({
 *   // ...
 *   plugins: [forumApiPlugin({ topicTagsMax: 10 })],
 * });
 * ```
 */
export const forumApiPlugin = ({ topicTagsMax }: ForumApiPluginOptions = {}) =>
  buildApiPlugin({
    manifest,
    analytics: {
      sources: forumAnalyticsSources,
      reports: [forumAnalyticsReport],
    },
    auditActions: [...forumAuditActions, ...forumPollAuditActions],
    contentMaintenance: [forumStatsMaintenance, forumPollMaintenance],
    contentNotifications: [commentNotifications, topicNotifications],
    contentTagLimits:
      topicTagsMax === undefined ? undefined : { [topicRef.id]: topicTagsMax },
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
